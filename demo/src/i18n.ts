import { init, t } from 'i18next';

import type { Resources } from './resources';

type Language = 'en' | 'ko';

const NAMES: Record<Language, string> = { en: 'English', ko: '한국어' };
const STORAGE_KEY = 'fullrate-demo-language';
const files = import.meta.glob<Resources[keyof Resources]>(
  './locales/*/*.json',
  { eager: true, import: 'default' },
);
const resources: Record<string, Record<string, object>> = {};
for (const [path, strings] of Object.entries(files)) {
  const [, language = '', namespace = ''] =
    /\/locales\/(\w+)\/(.+)\.json$/.exec(path) ?? [];
  resources[language] = { ...resources[language], [namespace]: strings };
}

function savedLanguage(): Language {
  return localStorage.getItem(STORAGE_KEY) === 'ko' ? 'ko' : 'en';
}

const language = savedLanguage();
void init({
  lng: language,
  fallbackLng: 'en',
  ns: Object.keys(resources.en ?? {}),
  defaultNS: 'common',
  resources,
  initAsync: false,
  interpolation: { escapeValue: false },
});
document.documentElement.lang = language;

// 화면 문구는 모듈을 읽을 때 정해지므로, 언어를 바꾸면 페이지를 다시 연다.
function setLanguage(next: Language) {
  localStorage.setItem(STORAGE_KEY, next);
  location.reload();
}

export { NAMES, language, setLanguage, t };
export type { Language };
