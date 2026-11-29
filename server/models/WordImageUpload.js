import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export default sequelize.define(
  'WordImageUpload',
  {
    wordId: { type: DataTypes.INTEGER, field: 'word_id', primaryKey: true },
    key: { type: DataTypes.STRING(128), primaryKey: true },
    fingerprint: { type: DataTypes.STRING(64), allowNull: false },
    result: { type: DataTypes.JSON, allowNull: false },
    expiresAt: { type: DataTypes.DATE, field: 'expires_at', allowNull: false },
  },
  { tableName: 'word_image_uploads', timestamps: false, indexes: [{ fields: ['expires_at'] }] }
);
