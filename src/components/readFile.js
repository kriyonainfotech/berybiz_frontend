import { trStatic } from '../i18n/index.jsx';

export function readFile(file) {
  if (!file?.size) return Promise.resolve(undefined);
  if (file.size > 2 * 1024 * 1024) return Promise.reject(new Error(trStatic('Choose a file up to 2 MB.')));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(trStatic('The file could not be read.')));
    reader.readAsDataURL(file);
  });
}
