import fs from 'node:fs/promises';
import path from 'node:path';
import logger from '../utils/logger.js';
import { getUserImageDir, getWordImagePath } from '../utils/wordImage.js';

const wordImageDir = (userId, wordId) => path.join(getUserImageDir(userId), String(wordId));

export function resolveWordImageFile(userId, wordId, fileKey) {
  return fileKey
    ? path.join(wordImageDir(userId, wordId), `${fileKey}.jpg`)
    : getWordImagePath(userId, wordId);
}

export async function saveWordImageFile(userId, wordId, fileKey, buffer) {
  const filePath = resolveWordImageFile(userId, wordId, fileKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  // Each revision has its own path and is published by the database after the write succeeds.
  await fs.writeFile(filePath, buffer, { flag: 'wx' });
}

async function removePath(target, context, options = {}) {
  try {
    await fs.rm(target, { ...options, force: true });
  } catch (err) {
    logger.warn('word-image-cleanup-failed', { ...context, message: err.message });
  }
}

export async function removeWordImageRevision(userId, wordId, fileKey) {
  await removePath(resolveWordImageFile(userId, wordId, fileKey), { userId, wordId });
}

export async function removeWordImageFile(userId, wordId) {
  await Promise.all([
    removeWordImageRevision(userId, wordId, null),
    removePath(wordImageDir(userId, wordId), { userId, wordId }, { recursive: true }),
  ]);
}

export async function removeUserWordImages(userId) {
  await removePath(getUserImageDir(userId), { userId }, { recursive: true });
}
