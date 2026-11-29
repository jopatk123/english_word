import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

export default sequelize.define(
  'WordImage',
  {
    id: { type: DataTypes.STRING(40), primaryKey: true },
    wordId: { type: DataTypes.INTEGER, field: 'word_id', allowNull: false },
    fileKey: { type: DataTypes.UUID, field: 'file_key', allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false },
    width: { type: DataTypes.INTEGER, allowNull: false },
    height: { type: DataTypes.INTEGER, allowNull: false },
    bytes: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: 'word_images', timestamps: false, indexes: [{ fields: ['word_id', 'position'] }] }
);
