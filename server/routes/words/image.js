import { readFile } from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { Word } from '../../models/index.js';
import { success, error, handleRouteError } from '../../utils/response.js';
import { WORD_IMAGE, buildDownloadName, WordImageError } from '../../utils/wordImage.js';
import { resolveWordImageFile } from '../../services/word-image-store.js';
import {
  appendWordImages,
  deleteGalleryImage,
  findWordGallery,
  galleryResult,
  getGalleryImage,
  replaceWordImage,
  wordImageRevision,
} from '../../services/word-image-gallery.js';

const router = Router();
const upload = (files) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: WORD_IMAGE.MAX_ORIGINAL_BYTES, files, fields: 0 },
  });

function handleUpload(parse) {
  return (req, res, next) =>
    parse(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') return error(res, '原始图片不能超过 5MB', 400);
      if (err.code === 'LIMIT_FILE_COUNT') return error(res, '一次最多上传 5 张图片', 400);
      return error(res, err.message || '上传失败', 400);
    });
}

const singleUpload = handleUpload(upload(1).single('image'));
const batchUpload = handleUpload(upload(WORD_IMAGE.MAX_PER_WORD).array('images'));
const imageHandler = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    handleRouteError(res, err);
  }
};

router.param('id', (req, res, next, raw) => {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) return error(res, '单词 ID 无效', 400);
  req.imageWordId = id;
  next();
});

const requireOwnedWord = imageHandler(async (req, _res, next) => {
  const owned = await Word.findOne({
    attributes: ['id'],
    where: { id: req.imageWordId, userId: req.userId },
  });
  if (!owned) throw new WordImageError('单词不存在', 404);
  next();
});

router.get(
  '/:id/images',
  imageHandler(async (req, res) => {
    const { images } = await findWordGallery(req.userId, req.imageWordId);
    res.vary('Authorization');
    res.setHeader('Cache-Control', 'private, no-cache');
    success(res, galleryResult(images));
  })
);

router.post(
  '/:id/images',
  requireOwnedWord,
  batchUpload,
  imageHandler(async (req, res) => {
    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
      return error(res, 'Idempotency-Key 需为 1～128 个字母、数字或 . _ : - 字符', 400);
    }
    if (!req.files?.length) return error(res, '请选择要上传的图片', 400);
    success(res, await appendWordImages(req.userId, req.imageWordId, req.files, key));
  })
);

const readImage = imageHandler(async (req, res) => {
  const { word, images } = await findWordGallery(req.userId, req.imageWordId);
  const image = getGalleryImage(images, req.params.imageId);
  const revision = req.params.imageId ? req.query.rev : undefined;
  if (revision !== undefined && revision !== wordImageRevision(image)) {
    return error(res, '记忆图片版本不存在', 404);
  }
  let buffer;
  try {
    buffer = await readFile(resolveWordImageFile(req.userId, word.id, image.fileKey));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return error(res, '记忆图片文件缺失', 404);
  }

  const download = ['1', 'true', 'download'].includes(String(req.query.download || ''));
  const filename = buildDownloadName(
    word.name,
    req.params.imageId ? images.indexOf(image) + 1 : undefined
  );
  res.setHeader('Content-Type', WORD_IMAGE.OUTPUT_MIME);
  res.vary('Authorization');
  res.setHeader('Cache-Control', revision ? 'private, max-age=604800' : 'private, no-cache');
  res.setHeader(
    'Content-Disposition',
    download ? `attachment; filename="${filename}"` : 'inline; filename="memory.jpg"'
  );
  res.send(buffer);
});

const replaceImage = imageHandler(async (req, res) => {
  if (!req.file?.buffer) return error(res, '请选择要上传的图片', 400);
  const { image, replaced, ...gallery } = await replaceWordImage(
    req.userId,
    req.imageWordId,
    req.params.imageId,
    req.file.buffer
  );
  const data = req.params.imageId
    ? { ...gallery, image }
    : { hasImage: true, width: image.width, height: image.height, bytes: image.bytes };
  success(res, data, replaced ? '记忆图片已替换' : '记忆图片已保存');
});

const deleteImage = imageHandler(async (req, res) => {
  const gallery = await deleteGalleryImage(req.userId, req.imageWordId, req.params.imageId);
  success(res, req.params.imageId ? gallery : { hasImage: gallery.hasImage }, '记忆图片已删除');
});

router
  .route('/:id/images/:imageId')
  .get(readImage)
  .put(requireOwnedWord, singleUpload, replaceImage)
  .delete(deleteImage);

router
  .route('/:id/image')
  .get(readImage)
  .post(requireOwnedWord, singleUpload, replaceImage)
  .delete(deleteImage);

export default router;
