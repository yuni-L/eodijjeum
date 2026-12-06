# 어디쯤 코딩 컨벤션

제품 범위는 [기획서](../SPEC.md), 브랜치·커밋·PR과 교차 QA는 [협업 지침](../AGENTS.md)을 따른다.

## 1. 언어와 표기

- 코드의 식별자(변수, 함수, 타입, 파일 이름)는 영어로 쓴다.
- 주석, 커밋 메시지, 문서, PR 본문은 한국어로 쓴다.
- 화면 문구와 시각 기준은 [승인 디자인](wireframe.md)을 따른다.
- 주석은 코드만 봐서는 알 수 없는 이유를 적을 때만 쓴다. 코드가 하는 일을 그대로 옮기지 않는다.
- 초기 코드의 서식을 따른다. 들여쓰기 2칸, 문자열은 큰따옴표, 문장 끝에는 세미콜론을 사용한다.

## 2. 폴더와 의존 방향

| 폴더 | 내용 | 의존 방향 |
| --- | --- | --- |
| `src/engine/` | 추천 계산. 순수 TypeScript. | 같은 폴더와 `src/shared/`만 |
| `src/shared/` | 서버와 브라우저가 함께 쓰는 타입과 상수 | 브라우저에서도 쓸 수 있는 코드 |
| `src/server/` | 카카오 호출, 모임 저장소, 권한, 환경 변수 | `engine`, `shared`, 서버용 패키지 |
| `src/app/api/` | Route Handler. 요청·권한 검증과 HTTP 응답 | 재사용할 작업은 `server`나 `engine`에 둔다 |
| `src/app/` (화면) | 페이지와 레이아웃 | `components`, `engine`, `shared`. 서버 컴포넌트는 `server`도 사용 가능 |
| `src/components/` | 화면 컴포넌트 | `engine`, `shared` |

- `engine`은 네트워크, 저장소, `next/*`, `process.env`를 쓰지 않는다. 서버의 추천 API와 브라우저의 배려 재점수가 같은 코드를 써야 하기 때문이다.
- 클라이언트 코드에서 `src/server/`를 import하지 않는다. 외부 서비스나 비밀 설정에 접근하는 서버 진입 모듈에 `import "server-only"`를 둔다. [Next.js 서버 전용 코드](https://nextjs.org/docs/app/getting-started/server-and-client-components#preventing-environment-poisoning)
- 비밀 환경 변수 읽기와 검증은 서버 설정 모듈에 모은다. `NEXT_PUBLIC_*`에는 지도 SDK 키처럼 브라우저에 공개할 값만 둔다.

## 3. 파일과 이름

- React 컴포넌트 파일은 `PascalCase.tsx`, 그 밖의 파일은 `kebab-case.ts`로 쓴다. Next가 정한 이름(`page.tsx`, `layout.tsx`, `route.ts`)은 그대로 쓴다.
- 스타일은 컴포넌트 옆에 `Name.module.css`로 둔다.
- 테스트는 대상 파일 옆에 `name.test.ts`로 둔다.
- export는 이름 있는 export를 쓴다. `page.tsx`, `layout.tsx`와 도구 설정 파일처럼 프레임워크나 도구가 default export를 요구할 때는 그 형식을 따른다.
- import는 `@/`(= `src/`) 별칭을 쓴다. 같은 폴더 안에서만 상대 경로를 쓴다.

## 4. TypeScript

- `strict`를 유지한다. `any`를 쓰지 않는다. 모르는 값은 `unknown`으로 받고 좁혀서 쓴다.
- 객체 모양과 유니온은 `type`을 기본으로 쓴다.
- **단위를 이름에 적는다.** `totalSeconds`, `goMinutes`, `walkMeters`처럼 쓴다. 카카오 응답은 초·미터 단위이고 화면은 분 단위라서, 이름에 단위가 없으면 섞이기 쉽다.
- 계산은 원래 정밀도로 하고, 분 단위 반올림은 화면에 표시할 때만 한다(SPEC 3장).
- 좌표는 `{ lat, lng }`로 통일한다. 카카오의 `x`(경도), `y`(위도)와 `[경도, 위도]` 배열은 카카오 어댑터 안에서만 다루고, 밖으로는 변환한 값을 내보낸다.
- 경로 없음과 필드 누락은 `null`이나 명시적인 상태로 표현한다. 무이동을 확인한 경우에만 이동 지표에 `0`을 사용한다.
- 결과와 오류는 구분 가능한 유니온으로 쓴다. 예: `{ kind: "ok", ... } | { kind: "no-route" } | { kind: "quota" } | { kind: "upstream-error" }`.
- 요청 본문과 카카오 응답 등 외부 값은 `unknown`에서 시작해 필요한 필드와 값의 범위를 검사한 뒤 타입을 좁힌다. 타입 단언(`as`)으로 검증을 대신하지 않는다.

## 5. React와 Next.js

- Next.js API는 설치된 버전에 해당하는 공식 문서나 로컬 문서를 확인한다.
- 컴포넌트는 서버 컴포넌트가 기본이다. 상태, 이벤트 또는 브라우저 API가 필요한 컴포넌트에 파일 맨 위에 `"use client"`를 적고, 필요한 범위에서 클라이언트 경계를 둔다.
- 브라우저에서 카카오 REST API, AI, 저장소가 필요한 작업은 Route Handler를 거친다. 지도 표시는 카카오맵 JavaScript SDK를 사용한다. 서버 컴포넌트는 같은 앱의 Route Handler에 HTTP 요청을 보내기보다 해당 서버 모듈을 직접 사용한다. 권한이 필요한 데이터는 서버 모듈에서 확인한다. [Next.js 서버 컴포넌트 지침](https://nextjs.org/docs/app/guides/backend-for-frontend#server-components)
- 컴포넌트의 props 타입은 사용하는 파일 가까이에 둔다. 여러 화면에서 쓰기 시작할 때 공유 컴포넌트로 분리한다.
- 버튼, 링크, 입력은 실제 `<button>`, `<a>`, `<input>` + `<label>`을 쓴다. 누를 수 있는 영역은 44px 이상으로 한다.

## 6. API와 데이터

일반 JSON API의 성공 응답은 각 기능의 계약을 따른다. 오류는 다음 형태를 사용한다.

```ts
type ApiError = {
  code: ApiErrorCode;
  message: string;
};

type ApiErrorResponse = { error: ApiError };
```

- API 오류에 안정적인 코드를 붙이고 화면은 코드로 분기한다. 입력 오류는 `400`, 권한 거부는 `403`, 조회 대상 없음은 `404`, 인원 마감은 `409`, 링크 만료는 `410`, 한도 소진은 `429`, 외부 서비스 장애는 `502`를 기본으로 쓴다. 정상 조회 후 추천할 경로가 없는 경우는 결과의 상태로 표현한다.
- 상태 확인 API와 추천 진행 스트림에는 대상에 맞는 응답 형식을 쓴다. 추천 스트림은 진행·완료·실패를 구분한다. 스트림 시작 이후의 실패는 일반 JSON API와 같은 오류 코드와 메시지를 오류 이벤트에 담는다.
- 주최자에게 데이터를 전달하는 Route Handler와 서버 컴포넌트는 같은 서버 변환 함수를 쓴다. 이 함수에서 허용된 필드만 골라 새 객체를 만든다. 링크 제출자의 좌표·정류장 이름·길찾기 URL이 빠졌는지 실제 응답 데이터와 JSON을 검사한다.
- 참여자 이름과 위치는 URL, 서버 로그, 오류 메시지에 넣지 않는다.
- 비밀 값(카카오 REST 키, AI 키, 저장소 토큰, 주최자 토큰)을 응답이나 로그에 넣지 않는다.

## 7. 스타일

- CSS Modules를 쓴다. 전역 스타일은 `src/app/globals.css`에만 둔다.
- 색은 `globals.css`의 변수(`--color-*`)만 쓴다. 컴포넌트 CSS에 색상 값을 직접 적지 않는다. 새 색이 필요하면 변수를 추가하고 디자인 문서와 맞춘다.
- 승인 디자인에 맞춰 모바일부터 만들고, 좁은 화면부터 넓은 화면까지 내용이 잘리지 않는지 확인한다.
- 클래스 이름은 `camelCase`로 쓴다(`styles.routeTable`).

## 8. 테스트와 검증

- 추천 점수·동점·경로 누락은 `engine`의 단위 테스트로 검증한다. 승인된 흐름에 중요한 권한, 동시 제출, 위치 정보 제거는 해당 서버 작업과 최종 응답에서 확인한다.
- 자동 테스트는 합성 경로 응답을 사용한다. M0 실측과 공개 시연은 실제 카카오 API를 사용한다.
- 앱 코드를 바꾼 경우 `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`로 확인한다. 테스트 명령이 성공해도 실행된 사례가 없었다면 그 상태를 그대로 기록한다.
- 범위를 나눠 구현한 변경은 AGENTS.md의 교차 QA 절차를 따른다.

서식만 바뀌는 diff가 반복되면 공용 포매터 도입을 검토한다. 입력 검증이 여러 기능에서 반복되고 공유할 스키마가 필요해지면 검증 라이브러리를 검토한다.
