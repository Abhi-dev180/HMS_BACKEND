const crypto = require('crypto');
const { supabase } = require('../config/supabase');
const { uploadAttachmentToCloudinary } = require('../services/cloudinaryService');

const BUCKET = 'hospital-images';

// POST /api/uploads — multipart "image" field → Supabase Storage (with Cloudinary / data URL fallback) → returns URL
const uploadImage = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No image uploaded' });

  const ext = (req.file.originalname.split('.').pop() || 'jpg').toLowerCase();
  const path = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  if (supabase) {
    try {
      const { error } = await supabase.storage.from(BUCKET).upload(path, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false
      });
      if (!error) {
        const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
        return res.status(201).json({ url: data.publicUrl });
      }
      console.warn('[upload] Supabase storage warning, falling back:', error.message);
    } catch (err) {
      console.warn('[upload] Supabase storage error, falling back:', err.message);
    }
  }

  try {
    const dataUri = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    const uploaded = await uploadAttachmentToCloudinary(dataUri, req.file.originalname);
    if (uploaded && uploaded.url) {
      return res.status(201).json({ url: uploaded.url });
    }
    return res.status(201).json({ url: dataUri });
  } catch (err) {
    console.error('[upload]', err);
    return res.status(500).json({ message: 'Upload failed' });
  }
};

module.exports = { uploadImage };
