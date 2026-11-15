const s3Service = require('../services/s3Service');
const postsHandler = require('./posts');
const placesHandler = require('./places');
const imagesHandler = require('./images');
const commentsHandler = require('./comments');
const { uploadFromFileId } = require('../utils/imageUpload');

const LIST_LIMIT = 8;

function truncate(str, max = 40) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

async function listRecentPosts(type) {
  const posts = await s3Service.readJSON(type);
  return [...posts]
    .sort((a, b) => (b.order || 0) - (a.order || 0))
    .slice(0, LIST_LIMIT)
    .map((p) => ({ uuid: p.uuid, label: truncate(`${p.title} — ${p.date}`) }));
}

async function listRecentPlaces() {
  const places = await s3Service.readJSON('placesdata');
  return places
    .slice(-LIST_LIMIT)
    .reverse()
    .map((p) => ({ uuid: p.uuid, label: truncate(`${p.name} — ${p.city.en}`) }));
}

async function listRecentImageEntries(dataFile) {
  const data = await s3Service.readJSON(dataFile);
  return data
    .slice(-LIST_LIMIT)
    .reverse()
    .map((item) => ({ uuid: item.uuid, label: truncate(`${item.city.en} / ${item.city.fa}`) }));
}

// Field definitions shared by the /add wizard for post-like types (blog, review, noises)
function postAddFields(type) {
  const fields = [
    { name: 'title', label: 'Title', prompt: 'What is the title?', type: 'text', required: true },
    { name: 'date', label: 'Date', prompt: 'What is the date? (e.g. تابستان ۰۳)', type: 'text', required: true },
    {
      name: 'body',
      label: 'Body',
      prompt: 'Send the body text. You can send it as several separate messages, one paragraph each — tap Done (or send /done) when finished.',
      type: 'multiline',
      required: true
    },
    { name: 'image', label: 'Image', prompt: 'Send a photo for this post, or tap Skip.', type: 'photo', required: false },
    { name: 'soundCloudLink', label: 'SoundCloud link', prompt: 'SoundCloud link? Send it, or tap Skip.', type: 'text', required: false }
  ];

  if (type === 'noises') {
    fields.push({ name: 'playlist', label: 'Playlist', prompt: 'Is this a playlist? (yes/no)', type: 'boolean', required: false });
  }

  fields.push({ name: 'spotifySongId', label: 'Spotify song ID', prompt: 'Spotify song ID? Send it, or tap Skip.', type: 'text', required: false });

  return fields;
}

const POST_EDIT_FIELDS = [
  { name: 'title', label: 'Title', prompt: 'Send the new title.', type: 'text' },
  { name: 'date', label: 'Date', prompt: 'Send the new date.', type: 'text' },
  { name: 'description', label: 'Description', prompt: 'Send the new description. You can send it as several messages — tap Done when finished.', type: 'multiline' },
  { name: 'body', label: 'Body', prompt: 'Send the new body text. You can send it as several messages, one paragraph each — tap Done when finished.', type: 'multiline' },
  { name: 'image', label: 'Image', prompt: 'Send the new photo.', type: 'photo' },
  { name: 'soundCloudLink', label: 'SoundCloud link', prompt: 'Send the new SoundCloud link.', type: 'text' },
  { name: 'spotifySongId', label: 'Spotify song ID', prompt: 'Send the new Spotify song ID.', type: 'text' },
  { name: 'order', label: 'Order', prompt: 'Send the new order (a number).', type: 'number' }
];

function postEntity(type, label) {
  return {
    key: type,
    label,
    canAdd: true,
    canEdit: true,
    canRemove: true,
    addFields: () => postAddFields(type),
    editFields: POST_EDIT_FIELDS,
    list: () => listRecentPosts(type),
    async add(data) {
      const imagePath = data.image ? await uploadFromFileId(data.image, type) : null;
      return postsHandler.addPost(
        type,
        data.title,
        data.body,
        data.date,
        '',
        'farsiPost',
        imagePath,
        data.soundCloudLink || null,
        !!data.playlist,
        data.spotifySongId || null
      );
    },
    async update(uuid, field, value) {
      if (field === 'image') {
        return postsHandler.updatePost(type, uuid, { image: await uploadFromFileId(value, type) });
      }
      return postsHandler.updatePost(type, uuid, { [field]: value });
    },
    async remove(uuid) {
      return postsHandler.deletePost(type, uuid);
    }
  };
}

const PLACE_ADD_FIELDS = [
  { name: 'name', label: 'Name', prompt: 'What is the venue name?', type: 'text', required: true },
  { name: 'city', label: 'City', prompt: 'What city? (English)', type: 'text', required: true },
  { name: 'cityFa', label: 'City (Farsi)', prompt: 'City name in Farsi? Send it, or tap Skip to reuse the English name.', type: 'text', required: false },
  { name: 'country', label: 'Country', prompt: 'What country? (English)', type: 'text', required: true },
  { name: 'countryFa', label: 'Country (Farsi)', prompt: 'Country name in Farsi? Send it, or tap Skip to reuse the English name.', type: 'text', required: false },
  { name: 'mapsQuery', label: 'Maps link', prompt: "Google Maps link? Open the place on Google Maps and copy the full address bar URL (it should contain \"@lat,lng\") — not the short share link, since that can't be centered on the map. Send it, or tap Skip.", type: 'text', required: false },
  { name: 'continent', label: 'Continent', prompt: 'Continent? Send it, or tap Skip.', type: 'text', required: false },
  { name: 'year', label: 'Year', prompt: 'Year visited? Send a number, or tap Skip.', type: 'number', required: false },
  { name: 'love', label: 'Love rating', prompt: 'Love rating (a number)? Send it, or tap Skip.', type: 'number', required: false },
  { name: 'image', label: 'Image', prompt: 'Send a photo of the place, or tap Skip.', type: 'photo', required: false },
  {
    name: 'note',
    label: 'Note',
    prompt: 'Send a note about this place. You can send it as several messages — tap Done when finished, or tap Skip.',
    type: 'multiline',
    required: false
  }
];

const PLACE_EDIT_FIELDS = [
  { name: 'name', label: 'Name', prompt: 'Send the new venue name.', type: 'text' },
  { name: 'city', label: 'City', prompt: 'Send the new city (English).', type: 'text' },
  { name: 'cityFa', label: 'City (Farsi)', prompt: 'Send the new city (Farsi).', type: 'text' },
  { name: 'country', label: 'Country', prompt: 'Send the new country (English).', type: 'text' },
  { name: 'countryFa', label: 'Country (Farsi)', prompt: 'Send the new country (Farsi).', type: 'text' },
  { name: 'continent', label: 'Continent', prompt: 'Send the new continent.', type: 'text' },
  { name: 'year', label: 'Year', prompt: 'Send the new year (a number).', type: 'number' },
  { name: 'love', label: 'Love rating', prompt: 'Send the new love rating (a number).', type: 'number' },
  { name: 'mapsQuery', label: 'Maps link', prompt: "Send the new Google Maps link — the full address bar URL (containing \"@lat,lng\"), not the short share link.", type: 'text' },
  { name: 'image', label: 'Image', prompt: 'Send the new photo.', type: 'photo' },
  { name: 'note', label: 'Note', prompt: 'Send the new note. You can send it as several messages — tap Done when finished.', type: 'multiline' }
];

const placeEntity = {
  key: 'place',
  label: 'Place',
  canAdd: true,
  canEdit: true,
  canRemove: true,
  addFields: () => PLACE_ADD_FIELDS,
  editFields: PLACE_EDIT_FIELDS,
  list: () => listRecentPlaces(),
  async add(data) {
    const fields = {
      name: data.name,
      city: data.city,
      cityFa: data.cityFa || data.city,
      country: data.country,
      countryFa: data.countryFa || data.country,
      continent: data.continent || null,
      year: data.year || null,
      love: data.love || null,
      mapsQuery: data.mapsQuery || null,
      note: data.note || null
    };
    return placesHandler.addPlace(fields, data.image || null);
  },
  async update(uuid, field, value) {
    if (field === 'image') {
      return placesHandler.updatePlace(uuid, {}, value);
    }
    return placesHandler.updatePlace(uuid, { [field]: value }, null);
  },
  async remove(uuid) {
    return placesHandler.deletePlace(uuid);
  }
};

function imageEntity(type, label, dataFile, folderLabel) {
  return {
    key: type,
    label,
    canAdd: true,
    canEdit: false,
    canRemove: true,
    addFields: () => [
      { name: 'cityEn', label: 'City (EN)', prompt: `What city is this ${folderLabel} photo from? (English)`, type: 'text', required: true },
      { name: 'cityFa', label: 'City (Farsi)', prompt: 'City name in Farsi? Send it, or tap Skip to reuse the English name.', type: 'text', required: false },
      { name: 'image', label: 'Image', prompt: 'Now send the photo.', type: 'photo', required: true }
    ],
    list: () => listRecentImageEntries(dataFile),
    async add(data) {
      return imagesHandler.handlePhotoUpload(type, `${data.cityEn} ${data.cityFa || data.cityEn}`, data.image);
    },
    async remove(uuid) {
      return type === 'postbox' ? imagesHandler.deletePostboxImage(uuid) : imagesHandler.deleteTrainImage(uuid);
    }
  };
}

const commentEntity = {
  key: 'comment',
  label: 'Comment',
  canAdd: true,
  canEdit: false,
  canRemove: false,
  addFields: () => [
    { name: 'text', label: 'Comment', prompt: 'Send the comment text. You can send it as several messages — tap Done when finished.', type: 'multiline', required: true }
  ],
  async add(data) {
    return commentsHandler.addComment(data.text);
  }
};

// Site meta (name/subtitle) has no list of items — there's only one, so
// editing it skips straight to the field picker (see wizard.js's `singleton`
// handling).
const metaEntity = {
  key: 'meta',
  label: 'Site meta',
  canAdd: false,
  canEdit: true,
  canRemove: false,
  singleton: true,
  editFields: [
    { name: 'name', label: 'Site name', prompt: 'Send the new site name.', type: 'text' },
    { name: 'subtitle', label: 'Subtitle', prompt: 'Send the new subtitle.', type: 'text' }
  ],
  async update(_uuid, field, value) {
    return postsHandler.updateMeta({ [field]: value });
  }
};

const ENTITIES = {
  blog: postEntity('blog', 'Blog post'),
  review: postEntity('review', 'Review'),
  noises: postEntity('noises', 'Noises'),
  place: placeEntity,
  postbox: imageEntity('postbox', 'Postbox image', 'postboxdata', 'postbox'),
  train: imageEntity('train', 'Train image', 'traindata', 'train'),
  comment: commentEntity,
  meta: metaEntity
};

function getEntity(key) {
  return ENTITIES[key] || null;
}

function entitiesFor(capability) {
  return Object.values(ENTITIES).filter((e) => e[capability]);
}

module.exports = {
  getEntity,
  entitiesFor
};
