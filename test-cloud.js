import 'dotenv/config';
import { v2 as cloudinary } from 'cloudinary';

const {
  CLOUDINARY_CLOUD_NAME: cloud,
  CLOUDINARY_API_KEY: key,
  CLOUDINARY_API_SECRET: secret
} = process.env;

const timestamp = Math.round(Date.now() / 1000);
const signature = cloudinary.utils.api_sign_request({ timestamp }, secret);

const form = new FormData();
form.append('file', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
form.append('api_key', key);
form.append('timestamp', String(timestamp));
form.append('signature', signature);

const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, {
  method: 'POST',
  body: form
});
console.log(res.status);
console.log(await res.text());