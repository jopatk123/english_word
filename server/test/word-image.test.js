/**
 * 测试：单词记忆图片上传 / 读取 / 替换 / 下载 / 删除
 * JWT 与 API Token 均可访问；压缩后体积严格 ≤ 300KB。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { initDB, User, Root, Word, WordImage, WordImageUpload, WordRoot } from '../models/index.js';
import { createApp } from '../app.js';
import { generateToken } from '../middleware/auth.js';
import { createToken } from '../services/api-tokens.js';
import { getWordImagePath, WORD_IMAGE } from '../utils/wordImage.js';
import { removeUserWordImages, resolveWordImageFile } from '../services/word-image-store.js';

async function storedPaths(wordId) {
  const images = await WordImage.findAll({ where: { wordId } });
  return images.map(({ fileKey }) => resolveWordImageFile(user.id, wordId, fileKey));
}

const suf = () => Date.now() + Math.random().toString(36).slice(2, 6);
const auth = (token) => ({ Authorization: `Bearer ${token}` });

const makeJpeg = (width, height) =>
  sharp({
    create: { width, height, channels: 3, background: { r: 48, g: 110, b: 200 } },
  })
    .jpeg({ quality: 88 })
    .toBuffer();

let app;
let user;
let jwtToken;
let apiToken;
let word;

beforeAll(async () => {
  await initDB();
  app = createApp();
  user = await User.create({ username: `word_image_${suf()}`, password: 'x' });
  jwtToken = generateToken(user);
  apiToken = (await createToken(user.id, { name: 'image-script' })).token;

  const root = await Root.create({ name: `imgroot_${suf()}`, meaning: '图', userId: user.id });
  word = await Word.create({ name: `apple${suf()}`, meaning: '苹果', userId: user.id });
  await WordRoot.create({ wordId: word.id, rootId: root.id });
});

afterAll(async () => {
  await removeUserWordImages(user.id);
});

describe('单词记忆图片', () => {
  it('未登录不能访问', async () => {
    const res = await request(app).get(`/api/words/${word.id}/image`);
    expect(res.status).toBe(401);
  });

  it('JWT 可上传，并返回 hasImage，文件不超过 300KB', async () => {
    const jpeg = await makeJpeg(960, 720);
    const res = await request(app)
      .post(`/api/words/${word.id}/image`)
      .set(auth(jwtToken))
      .attach('image', jpeg, { filename: 'memory.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(200);
    expect(res.body.data.hasImage).toBe(true);
    expect(res.body.data.bytes).toBeLessThanOrEqual(WORD_IMAGE.MAX_BYTES);
    expect(res.body.msg).toMatch(/已保存/);

    const [filename] = await storedPaths(word.id);
    const stored = await fs.readFile(filename);
    expect(stored.length).toBeLessThanOrEqual(WORD_IMAGE.MAX_BYTES);

    const detail = await request(app).get(`/api/words/${word.id}`).set(auth(jwtToken));
    expect(detail.body.data.hasImage).toBe(true);
    expect(detail.body.data).not.toHaveProperty('imageExt');
  });

  it('API Token 可以查看、下载和替换图片', async () => {
    const preview = await request(app).get(`/api/words/${word.id}/image`).set(auth(apiToken));
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toMatch(/image\/jpeg/);
    expect(preview.headers['content-disposition']).toMatch(/inline/);
    expect(preview.headers['cache-control']).toBe('private, no-cache');

    const download = await request(app)
      .get(`/api/words/${word.id}/image`)
      .query({ download: 1 })
      .set(auth(apiToken));
    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toMatch(/attachment/);
    expect(download.headers['content-disposition']).toMatch(/memory\.jpg/);

    const replacement = await makeJpeg(1280, 800);
    const replaced = await request(app)
      .post(`/api/words/${word.id}/image`)
      .set(auth(apiToken))
      .attach('image', replacement, { filename: 'next.png', contentType: 'image/png' });
    expect(replaced.status).toBe(200);
    expect(replaced.body.msg).toMatch(/已替换/);
    expect(replaced.body.data.bytes).toBeLessThanOrEqual(WORD_IMAGE.MAX_BYTES);
  });

  it('过小的图片被拒绝', async () => {
    const tiny = await makeJpeg(200, 200);
    const res = await request(app)
      .post(`/api/words/${word.id}/image`)
      .set(auth(jwtToken))
      .attach('image', tiny, { filename: 'tiny.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.msg).toMatch(/最短边/);
  });

  it('不能读取其他用户的图片', async () => {
    const other = await User.create({ username: `word_image_other_${suf()}`, password: 'x' });
    const otherToken = generateToken(other);
    const res = await request(app).get(`/api/words/${word.id}/image`).set(auth(otherToken));
    expect(res.status).toBe(404);
    expect(res.body.msg).toMatch(/不存在/);
  });

  it('删除图片后详情 hasImage 为 false，文件被清掉', async () => {
    const [filePath] = await storedPaths(word.id);
    const res = await request(app).delete(`/api/words/${word.id}/image`).set(auth(jwtToken));
    expect(res.status).toBe(200);
    expect(res.body.data.hasImage).toBe(false);

    const detail = await request(app).get(`/api/words/${word.id}`).set(auth(jwtToken));
    expect(detail.body.data.hasImage).toBe(false);

    await expect(fs.access(filePath)).rejects.toThrow();
  });

  it('删除单词时同步删除记忆图片文件', async () => {
    const jpeg = await makeJpeg(800, 800);
    await request(app)
      .post(`/api/words/${word.id}/image`)
      .set(auth(jwtToken))
      .attach('image', jpeg, { filename: 'memory.jpg', contentType: 'image/jpeg' });
    const [filePath] = await storedPaths(word.id);
    await fs.access(filePath);

    const del = await request(app).delete(`/api/words/${word.id}`).set(auth(jwtToken));
    expect(del.status).toBe(200);
    await expect(fs.access(filePath)).rejects.toThrow();
  });

  it('删除词根导致孤立单词被删除时，同步清理其记忆图片文件', async () => {
    const root = await Root.create({
      name: `imgroot_del_${suf()}`,
      meaning: '待删',
      userId: user.id,
    });
    const orphanWord = await Word.create({
      name: `imgdel_${suf()}`,
      meaning: '待删',
      userId: user.id,
    });
    await WordRoot.create({ wordId: orphanWord.id, rootId: root.id });

    const jpeg = await makeJpeg(800, 800);
    await request(app)
      .post(`/api/words/${orphanWord.id}/image`)
      .set(auth(jwtToken))
      .attach('image', jpeg, { filename: 'memory.jpg', contentType: 'image/jpeg' });

    const [filePath] = await storedPaths(orphanWord.id);
    await fs.access(filePath);

    const del = await request(app).delete(`/api/roots/${root.id}`).set(auth(jwtToken));
    expect(del.status).toBe(200);

    expect(await Word.findByPk(orphanWord.id)).toBeNull();
    await expect(fs.access(filePath)).rejects.toThrow();
  });
});

describe('多图与 Agent 接口', () => {
  let entry;
  let url;
  let first;
  let second;
  let small;

  beforeAll(async () => {
    const root = await Root.create({ name: `gallery_${suf()}`, meaning: '图', userId: user.id });
    entry = await Word.create({ name: `gallery${suf()}`, meaning: '图', userId: user.id });
    await WordRoot.create({ wordId: entry.id, rootId: root.id });
    url = `/api/words/${entry.id}/images`;
    [first, second, small] = await Promise.all([
      makeJpeg(800, 800),
      makeJpeg(960, 720),
      makeJpeg(140, 140),
    ]);
  });

  it('沿用旧图片路径，追加后返回稳定的图片 ID；旧接口替换和删除首图', async () => {
    await entry.update({ imageExt: 'jpg', imageCount: 1 });
    const legacyFile = getWordImagePath(user.id, entry.id);
    await fs.mkdir(path.dirname(legacyFile), { recursive: true });
    await fs.writeFile(legacyFile, first);

    const manifest = await request(app).get(url).set(auth(apiToken));
    const [oldImage] = manifest.body.data.images;
    expect(manifest.body.data.imageCount).toBe(1);
    const preview = await request(app)
      .get(`${url}/${oldImage.id}`)
      .query({ rev: oldImage.revision })
      .set(auth(apiToken));
    expect(preview.body.equals(first)).toBe(true);
    expect(preview.headers['cache-control']).toBe('private, max-age=604800');
    expect(preview.headers.vary).toContain('Authorization');
    expect(manifest.headers['cache-control']).toBe('private, no-cache');

    const append = await request(app)
      .post(url)
      .set(auth(apiToken))
      .attach('images', second, 'new.jpg');
    expect(append.status).toBe(200);
    expect(append.body.data.imageCount).toBe(2);
    expect(append.body.data.images[0].id).toBe(oldImage.id);
    const secondId = append.body.data.images[1].id;
    expect(append.body.data.results[0]).toMatchObject({
      status: 'created',
      image: { id: secondId },
    });

    const legacyUrl = `/api/words/${entry.id}/image`;
    await request(app)
      .post(legacyUrl)
      .set(auth(apiToken))
      .attach('image', second, 'replacement.jpg')
      .expect(200);
    const replaced = await request(app).get(url).set(auth(apiToken));
    expect(replaced.body.data.images.map(({ id }) => id)).toEqual([oldImage.id, secondId]);
    expect(replaced.body.data.images[0].width).toBe(960);
    await expect(fs.access(legacyFile)).rejects.toMatchObject({ code: 'ENOENT' });

    const deleted = await request(app).delete(legacyUrl).set(auth(apiToken));
    expect(deleted.body.data.hasImage).toBe(true);
    expect(
      (await request(app).get(url).set(auth(apiToken))).body.data.images.map(({ id }) => id)
    ).toEqual([secondId]);
  });

  it('逐张返回结果；相同请求并发重试仅保存一次，键与内容冲突返回 409', async () => {
    const send = (image = first) =>
      request(app)
        .post(url)
        .set(auth(apiToken))
        .set('Idempotency-Key', 'gallery-batch')
        .attach('images', image, 'good.jpg')
        .attach('images', small, 'small.jpg')
        .attach('images', first.subarray(0, first.length - 300), 'truncated.jpg');
    const [one, two] = await Promise.all([send(), send()]);
    expect(one.status).toBe(200);
    expect(two.body).toEqual(one.body);
    expect(one.body.data.imageCount).toBe(2);
    expect(one.body.data.results).toMatchObject([
      { index: 0, status: 'created', image: { width: 800 } },
      { index: 1, status: 'failed', error: { code: 'invalid_image' } },
      { index: 2, status: 'failed', error: { code: 'invalid_image' } },
    ]);
    expect((await request(app).get(url).set(auth(apiToken))).body.data.imageCount).toBe(2);
    await send(second).expect(409);
  });

  it('不同请求并发追加也遵守上限，支持按张数筛选和逐张替换、删除', async () => {
    const send = () =>
      request(app)
        .post(url)
        .set(auth(apiToken))
        .attach('images', first, 'first.jpg')
        .attach('images', second, 'second.jpg');
    const pair = await Promise.all([send(), send()]);
    expect(pair.map((res) => res.status)).toEqual([200, 200]);
    const statuses = pair.flatMap((res) => res.body.data.results.map(({ status }) => status));
    expect(statuses.filter((status) => status === 'created')).toHaveLength(3);
    const { body } = await request(app).get(url).set(auth(apiToken));
    expect(body.data.imageCount).toBe(5);

    const wordsUrl = `/api/words?keyword=${entry.name}`;
    expect(
      (await request(app).get(`${wordsUrl}&maxImages=1`).set(auth(apiToken))).body.data
    ).toEqual([]);
    const list = await request(app).get(`${wordsUrl}&maxImages=5&hasImage=1`).set(auth(apiToken));
    expect(list.body.data).toMatchObject([{ id: entry.id, imageCount: 5, hasImage: true }]);
    await request(app).get(`${wordsUrl}&maxImages=1.5`).set(auth(apiToken)).expect(400);

    const image = body.data.images.at(-1);
    const imageUrl = `${url}/${image.id}`;
    const before = await request(app)
      .get(imageUrl)
      .query({ rev: image.revision })
      .set(auth(apiToken))
      .expect(200);
    const replaced = await request(app)
      .put(imageUrl)
      .set(auth(apiToken))
      .attach('image', await makeJpeg(1024, 768), 'replacement.jpg')
      .expect(200);
    expect(replaced.body.data.image).toMatchObject({ id: image.id, width: 1024 });
    expect(replaced.body.data.imageCount).toBe(5);
    const newRevision = replaced.body.data.image.revision;
    expect(newRevision).not.toBe(image.revision);
    await request(app).get(imageUrl).query({ rev: image.revision }).set(auth(apiToken)).expect(404);
    const refreshed = await request(app)
      .get(imageUrl)
      .query({ rev: newRevision })
      .set(auth(apiToken))
      .set('If-None-Match', before.headers.etag)
      .expect(200);
    expect(refreshed.headers['cache-control']).toBe('private, max-age=604800');
    const download = await request(app)
      .get(`${url}/${image.id}?download=1`)
      .set(auth(apiToken))
      .expect(200);
    expect(download.headers['content-disposition']).toMatch(/memory-5\.jpg/);

    const removed = await request(app).delete(`${url}/${image.id}`).set(auth(apiToken)).expect(200);
    expect(removed.body.data.imageCount).toBe(4);
    await request(app).get(`${url}/${image.id}`).set(auth(apiToken)).expect(404);
  });

  it('按词归属隔离读写，删除单词同时清理所有文件和上传回执', async () => {
    const other = await User.create({ username: `gallery_other_${suf()}`, password: 'x' });
    const otherToken = generateToken(other);
    const { body } = await request(app).get(url).set(auth(apiToken)).expect(200);
    const [image] = body.data.images;
    const imageUrl = `${url}/${image.id}`;
    await request(app).get(url).set(auth(otherToken)).expect(404);
    await request(app).get(imageUrl).set(auth(otherToken)).expect(404);
    await request(app)
      .get(imageUrl)
      .query({ rev: image.revision })
      .set(auth(otherToken))
      .expect(404);
    await request(app)
      .post(url)
      .set(auth(otherToken))
      .attach('images', first, 'image.jpg')
      .expect(404);
    await request(app)
      .put(imageUrl)
      .set(auth(otherToken))
      .attach('image', first, 'image.jpg')
      .expect(404);
    await request(app).delete(imageUrl).set(auth(otherToken)).expect(404);

    const files = await storedPaths(entry.id);
    expect(files).toHaveLength(4);
    expect(await WordImageUpload.count({ where: { wordId: entry.id } })).toBe(1);
    await request(app).delete(`/api/words/${entry.id}`).set(auth(jwtToken)).expect(200);
    for (const file of files)
      await expect(fs.access(file)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await WordImage.count({ where: { wordId: entry.id } })).toBe(0);
    expect(await WordImageUpload.count({ where: { wordId: entry.id } })).toBe(0);
  });
});
