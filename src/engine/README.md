# engine

추천 계산(후보 선정, 경로 선택, 공평성 점수)을 두는 곳이다. 계산식은 [기획서](../../SPEC.md) 3장, 코드 경계는 [코딩 컨벤션](../../docs/coding-convention.md)을 따른다.

- 네트워크, 저장소, Next.js API를 import하지 않는 순수 TypeScript로 쓴다.
- 서버의 추천 API와 브라우저의 배려 재점수가 같은 코드를 쓴다.
- 테스트는 같은 폴더에 `*.test.ts`로 두고 `npm test`로 돌린다.
