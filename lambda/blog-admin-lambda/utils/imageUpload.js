const telegramService = require('../services/telegramService');
const s3Service = require('../services/s3Service');

// Download a Telegram photo by file_id and upload it to S3 (Misc folder),
// returning just the filename the way posts expect it.
async function uploadFromFileId(fileId, type) {
  const { buffer, extension } = await telegramService.downloadFile(fileId);
  const fileName = `${type}_${Date.now()}.${extension}`;
  return s3Service.uploadImageToS3(buffer, 'Misc', fileName);
}

module.exports = {
  uploadFromFileId
};
