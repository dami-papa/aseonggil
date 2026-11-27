# 아성길 · 아이 성장 길잡이

아이 생년월일과 동네만 넣으면 오늘 날씨·미세먼지까지 반영해
코디·접종·놀이·수면 가이드를 모아 주는 육아 웹앱입니다.

- **웹앱 주소**: https://dami-papa.github.io/aseonggil/
- **아이폰에서 앱처럼 쓰기**: Safari로 주소를 연 뒤 **공유 → 홈 화면에 추가**.
  홈 화면 아이콘 이름은 `아성길`로 표시됩니다.

## 배포 구조

- `main` — 원본/작업 브랜치
- `gh-pages` — GitHub Pages가 실제로 서빙하는 브랜치 (루트 `/`)
- 수정한 내용은 `main`에 커밋한 뒤 `gh-pages`로도 반영해야 웹사이트에 나타납니다.

```
git checkout main && git push origin main
git checkout gh-pages && git merge main && git push origin gh-pages
```

## 파일

- `index.html` — 앱 전체(단일 파일)
- `apple-touch-icon.png` — 홈 화면 추가 시 쓰이는 180×180 아이콘
