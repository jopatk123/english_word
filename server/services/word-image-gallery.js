import { createHash, randomUUID } from 'node:crypto';
import { Op, Transaction } from 'sequelize';
import { sequelize, Word, WordImage, WordImageUpload } from '../models/index.js';
import { WORD_IMAGE, WordImageError, processWordImage } from '../utils/wordImage.js';
import { removeWordImageRevision, saveWordImageFile } from './word-image-store.js';

const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

function toGallery(word) {
  const legacy = word.imageExt ? [{ id: `legacy-${word.id}`, fileKey: null, position: 0 }] : [];
  return [...legacy, ...word.images].sort((a, b) => a.position - b.position);
}

export async function findWordGallery(userId, wordId, transaction) {
  const word = await Word.findOne({
    where: { id: wordId, userId },
    include: [{ model: WordImage, as: 'images' }],
    transaction,
  });
  if (!word) throw new WordImageError('单词不存在', 404);
  return { word, images: toGallery(word) };
}

export function wordImageRevision(image) {
  return image.fileKey ?? 'legacy';
}

function publicImage(image) {
  const { id, width, height, bytes } = image;
  return {
    id,
    revision: wordImageRevision(image),
    width: width ?? null,
    height: height ?? null,
    bytes: bytes ?? null,
  };
}

export function galleryResult(images) {
  return {
    images: images.map(publicImage),
    imageCount: images.length,
    hasImage: images.length > 0,
    maxImages: WORD_IMAGE.MAX_PER_WORD,
  };
}

// SQLite uses one connection for :memory: databases. Serialize gallery writes there too.
let memoryWrites = Promise.resolve();

function writeTransaction(work) {
  const run = () => sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, work);
  if (sequelize.options.storage !== ':memory:') return run();
  const pending = memoryWrites.then(run);
  memoryWrites = pending.catch(() => {});
  return pending;
}

async function mutateGallery(userId, wordId, mutate) {
  const added = [];
  const retired = [];
  const cleanup = (keys) =>
    Promise.all(keys.map((key) => removeWordImageRevision(userId, wordId, key)));

  let result;
  try {
    result = await writeTransaction(async (transaction) => {
      const { word, images } = await findWordGallery(userId, wordId, transaction);
      const save = async (processed, position, id = randomUUID()) => {
        const { buffer, width, height, bytes } = processed;
        const fileKey = randomUUID();
        added.push(fileKey);
        await saveWordImageFile(userId, wordId, fileKey, buffer);
        const [image] = await WordImage.upsert(
          { id, wordId, fileKey, position, width, height, bytes },
          { transaction }
        );
        return image;
      };
      const retire = (image) => {
        retired.push(image.fileKey);
        if (!image.fileKey) word.imageExt = null;
      };
      const value = await mutate({ images, save, retire, transaction });
      await word.update({ imageExt: word.imageExt, imageCount: images.length }, { transaction });
      return value;
    });
  } catch (err) {
    await cleanup(added);
    throw err;
  }
  await cleanup(retired);
  return result;
}

function fingerprintFiles(files) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(JSON.stringify([file.originalname, file.buffer.length]));
    hash.update(file.buffer);
  }
  return hash.digest('hex');
}

async function readReceipt(wordId, key, fingerprint, transaction) {
  const receipt = await WordImageUpload.findOne({ where: { wordId, key }, transaction });
  if (!receipt || receipt.expiresAt <= new Date()) return null;
  if (receipt.fingerprint !== fingerprint) {
    throw new WordImageError('同一 Idempotency-Key 只能重试原始上传请求', 409);
  }
  return receipt.result;
}

export async function appendWordImages(userId, wordId, files, key) {
  const fingerprint = key ? fingerprintFiles(files) : null;
  if (key) {
    // The route has already checked ownership. Recheck inside the write transaction as well.
    const replay = await readReceipt(wordId, key, fingerprint);
    if (replay) return replay;
  }

  const prepared = [];
  // Process in order with bounded memory and without holding SQLite's write lock.
  for (const file of files) {
    try {
      prepared.push({ processed: await processWordImage(file.buffer) });
    } catch (err) {
      if (!(err instanceof WordImageError)) throw err;
      prepared.push({ error: { code: 'invalid_image', message: err.message } });
    }
  }

  return mutateGallery(userId, wordId, async ({ images, save, transaction }) => {
    if (key) {
      const replay = await readReceipt(wordId, key, fingerprint, transaction);
      if (replay) return replay;
    }

    const results = [];
    let position = (images.at(-1)?.position ?? -1) + 1;
    for (const [index, entry] of prepared.entries()) {
      const item = { index, filename: files[index].originalname };
      if (entry.error) {
        results.push({ ...item, status: 'failed', error: entry.error });
      } else if (images.length >= WORD_IMAGE.MAX_PER_WORD) {
        results.push({
          ...item,
          status: 'failed',
          error: {
            code: 'image_limit',
            message: `每个单词最多保存 ${WORD_IMAGE.MAX_PER_WORD} 张图片`,
          },
        });
      } else {
        const image = await save(entry.processed, position++);
        images.push(image);
        results.push({ ...item, status: 'created', image: publicImage(image) });
      }
    }

    const result = { ...galleryResult(images), results };
    if (key) {
      const now = new Date();
      await WordImageUpload.destroy({ where: { expiresAt: { [Op.lte]: now } }, transaction });
      await WordImageUpload.create(
        { wordId, key, fingerprint, result, expiresAt: new Date(+now + RECEIPT_TTL_MS) },
        { transaction }
      );
    }
    return result;
  });
}

function imageIndex(images, imageId) {
  if (imageId === undefined) return images.length ? 0 : -1;
  return images.findIndex(({ id }) => id === imageId);
}

export function getGalleryImage(images, imageId) {
  const image = images[imageIndex(images, imageId)];
  if (!image) throw new WordImageError('记忆图片不存在', 404);
  return image;
}

export async function replaceWordImage(userId, wordId, imageId, buffer) {
  const processed = await processWordImage(buffer);
  return mutateGallery(userId, wordId, async ({ images, save, retire }) => {
    const index = imageIndex(images, imageId);
    if (index < 0 && imageId !== undefined) throw new WordImageError('记忆图片不存在', 404);

    const previous = images[index];
    const image = await save(processed, previous?.position ?? 0, previous?.id);
    if (previous) {
      images[index] = image;
      retire(previous);
    } else {
      images.push(image);
    }
    return { ...galleryResult(images), image: publicImage(image), replaced: Boolean(previous) };
  });
}

export function deleteGalleryImage(userId, wordId, imageId) {
  return mutateGallery(userId, wordId, async ({ images, retire, transaction }) => {
    const image = getGalleryImage(images, imageId);
    if (image.fileKey) await image.destroy({ transaction });
    images.splice(images.indexOf(image), 1);
    retire(image);
    return galleryResult(images);
  });
}
