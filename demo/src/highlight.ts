import hljs from 'highlight.js/lib/core';
import typescript from 'highlight.js/lib/languages/typescript';

// 데모의 코드는 모두 TypeScript다. 필요한 문법 하나만 등록해 번들을 작게 둔다.
hljs.registerLanguage('typescript', typescript);

// 코드를 강조한 HTML로 바꾼다. highlight.js가 코드의 특수 문자를 이스케이프한다.
function highlight(code: string) {
  return hljs.highlight(code, { language: 'typescript' }).value;
}

export { highlight };
