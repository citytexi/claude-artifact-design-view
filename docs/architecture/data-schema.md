---
id: data-schema
title: 데이터 스키마 명세
category: architecture
status: living
verified: 2026-12-03
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.1–4.4, 4.8, 7)
related_adr: [ADR-0001, ADR-0003, ADR-0004, ADR-0008, ADR-0013]
related_architecture: [data-contract]
related_code: schema/node.schema.json, schema/screen.schema.json, schema/component.schema.json, schema/document.schema.json, schema/vendor/dtcg/, cli/src/structure.ts structureRules, cli/src/tokens.ts, cli/src/bindings.ts collectBindings, cli/src/token-rules.ts tokenRules
tags: [architecture, data, schema]
---

# 데이터 스키마 명세

> 상시 갱신되는 **구현 가이드**다. 결정 근거는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 변동 수치는 적지 않는다.

`design/` 폴더의 파일별 필드 계약이다. 폴더 형식과 큰 규칙은 [data-contract.md](data-contract.md)에 있다. 기계가 읽는 계약은 `schema/`의 JSON Schema이고, 이 문서와 스키마가 다르면 스키마가 맞다. 이 문서를 고친다.

## 파일과 스키마

| 데이터 파일 | 스키마 | 루트 |
|---|---|---|
| `document.json` | `schema/document.schema.json` | 문서 객체 |
| `screens/<screenId>.json` | `schema/screen.schema.json` | `FRAME` 노드 하나 |
| `components/<componentId>.json` | `schema/component.schema.json` | `COMPONENT` 또는 `COMPONENT_SET` 노드 하나 |
| `tokens/*.tokens.json` | `schema/vendor/dtcg/2025.10/format.json` (DTCG 공식) | DTCG 그룹 |
| `tokens/resolver.json` | `schema/vendor/dtcg/2025.10/resolver.json` (DTCG 공식) | Resolver 문서 |

- 이 키트의 스키마는 JSON Schema 2020-12다. 노드 종류마다 허용 필드를 닫기 위해 `unevaluatedProperties`를 쓴다.
- DTCG 공식 스키마는 draft-07이다. 검증기는 두 초안을 따로 등록한다(예: Ajv의 `Ajv2020`과 `Ajv`).
- 노드 정의는 `schema/node.schema.json`의 `$defs`에 모여 있고, 화면·컴포넌트 스키마가 이를 참조한다.
- `$id`는 `https://github.com/citytexi/claude-artifact-design-view/schema/1/<파일>`이다. 식별자일 뿐 내려받는 주소가 아니다. 경로의 `1`은 `schemaVersion`이다.
- 데이터 파일에 `$schema` 필드를 쓰지 않는다(정의되지 않은 필드는 오류). 편집기 자동 완성은 편집기 설정에서 파일 패턴과 스키마를 연결한다.

## 공통 규칙

| 규칙 | 내용 |
|---|---|
| 닫힌 필드 | 모든 객체는 정의된 필드만 허용한다. 오타나 지원하지 않는 Figma 필드는 버려지지 않고 오류가 된다. |
| 이름과 의미 | Figma REST API 노드 구조를 따른다(ADR-0003). 아래 "Figma와 다른 점"만 예외다. |
| 단위 | 길이는 px, 색 채널과 불투명도는 0~1, 시간(`timeout`, `delay`, `duration`)은 ms, 이미지 회전은 도(degree). Figma REST와 같다. |
| 노드 id | Figma 노드 id 문자열(`1:23`, `I1:23;4:56`). 공백 없음. 한 디자인의 모든 화면·컴포넌트에서 유일하다. |
| 기본값 | 생략한 선택 필드는 Figma 기본값을 뜻한다(`visible: true`, `opacity: 1`, `blendMode: PASS_THROUGH` 등). 뷰어는 생략을 "값 없음"으로 표시할 수 있지만 다른 값으로 대체하지 않는다. |
| 토큰 참조 | DTCG 중괄호 참조 문자열(`{color.primary}`). 패턴은 DTCG `format.json#/definitions/curlyBraceReference`와 같다. |

## `document.json`

| 필드 | 필수 | 내용 |
|---|---|---|
| `schemaVersion` | 예 | 정수. 현재 `1`. 스키마가 바뀔 때마다 올리고 `migrate`가 옮긴다. |
| `name` | 예 | 디자인 이름 |
| `pages[]` | 예 | 하나 이상 |
| `pages[].id` | 예 | Figma 페이지 id |
| `pages[].name` | 예 | 페이지 이름 |
| `pages[].screens[]` | 예 | 화면 파일 id(파일 이름에서 `.json`을 뺀 것). 캔버스 순서. 소문자·숫자·하이픈(`home`, `sign-in`). |
| `pages[].flowStartingPoints[]` | 아니요 | `{ nodeId, name, description? }`. `nodeId`는 이 페이지 화면의 루트 `FRAME` id. |

화면 파일 이름은 Figma id 대신 짧은 슬러그를 쓴다. Figma id의 `:`와 `;`는 파일 이름에 맞지 않기 때문이다. 노드 사이 참조(`destinationId`, `componentId`, `flowStartingPoints[].nodeId`)는 파일 이름이 아니라 노드 id를 쓴다.

## 노드

### 1차 지원 노드 타입

| 타입 | 그리는 방법 | 비고 |
|---|---|---|
| `FRAME` | 박스 + 자식 | 화면 루트는 항상 `FRAME` |
| `GROUP` | 자식만 | `children` 필수 |
| `RECTANGLE` | 박스 | |
| `ELLIPSE` | 박스에 내접한 타원 | 호(`arcData`)는 미지원 |
| `LINE` | 선 | |
| `VECTOR`, `STAR`, `REGULAR_POLYGON` | `fillGeometry`·`strokeGeometry` 경로 | 경로 필수. 뷰어가 모양을 다시 계산하지 않는다 |
| `BOOLEAN_OPERATION` | 자신의 `fillGeometry`·`strokeGeometry` | 자식은 레이어 패널용으로 저장하고 그리지 않는다 |
| `TEXT` | 텍스트 | |
| `COMPONENT` | 박스 + 자식 | `components/` 파일의 루트이거나 `COMPONENT_SET`의 자식에만 |
| `COMPONENT_SET` | 박스 + variant 자식 | `components/` 파일의 루트에만. 자식은 모두 `COMPONENT` |
| `INSTANCE` | 박스 + 펼친 자식 | `componentId` 필수 |

이 밖의 타입(`SECTION`, `SLICE`, `STICKY`, `CONNECTOR`, `WASHI_TAPE`, `TABLE` 등)은 검증 오류다. 화면 안에 `COMPONENT`나 `COMPONENT_SET`이 있어도 오류다. 메인 컴포넌트는 `components/`로 옮긴다.

### 노드별 필드

노드 정의는 Figma의 mixin처럼 trait를 조합한다(`node.schema.json`의 `*Trait`).

| trait | 필드 | 쓰는 타입 |
|---|---|---|
| `baseTrait` | `id`·`name`·`type`(필수), `visible`, `boundVariables`, `interactions` | 전부 |
| `layoutChildTrait` | `absoluteBoundingBox`(필수), `constraints`, `layoutAlign`, `layoutGrow`, `layoutPositioning`, `layoutSizingHorizontal`·`layoutSizingVertical`, `minWidth`·`maxWidth`·`minHeight`·`maxHeight` | 전부 |
| `blendTrait` | `opacity`, `blendMode`, `effects` | 전부 |
| `geometryTrait` | `fills`, `strokes`, `strokeWeight`, `individualStrokeWeights`, `strokeAlign`, `strokeJoin`, `strokeDashes` | `GROUP` 외 전부 |
| `cornerTrait` | `cornerRadius`, `rectangleCornerRadii`(좌상·우상·우하·좌하), `cornerSmoothing` | `FRAME`, `RECTANGLE`, 벡터류, 컴포넌트류, `INSTANCE` |
| `containerTrait` | `children`(뒤에서 앞 순서), `clipsContent` | `FRAME`, `GROUP`, `BOOLEAN_OPERATION`, `COMPONENT`, `INSTANCE` |
| `autoLayoutTrait` | `layoutMode`(`NONE`·`HORIZONTAL`·`VERTICAL`), `layoutWrap`, `primaryAxisSizingMode`, `counterAxisSizingMode`, `primaryAxisAlignItems`, `counterAxisAlignItems`, `counterAxisAlignContent`, `padding*`, `itemSpacing`, `counterAxisSpacing`, `itemReverseZIndex`, `strokesIncludedInLayout` | `FRAME`, 컴포넌트류, `INSTANCE` |
| `overlayTrait` | `overlayPositionType`, `overlayBackground`, `overlayBackgroundInteraction` | `FRAME` |
| `pathTrait` | `fillGeometry`(필수), `strokeGeometry` | 벡터류, `BOOLEAN_OPERATION` |
| `componentDocTrait` | `description`, `documentationLinks[]` | `COMPONENT`, `COMPONENT_SET` |

타입 고유 필드:

- `LINE`, 벡터류: `strokeCap`.
- `BOOLEAN_OPERATION`: `booleanOperation`(`UNION`·`INTERSECT`·`SUBTRACT`·`EXCLUDE`, 필수).
- `TEXT`: `characters`·`style`(필수), `characterStyleOverrides`, `styleOverrideTable`.
- `COMPONENT`: `componentPropertyDefinitions`.
- `COMPONENT_SET`: `componentPropertyDefinitions`(필수), `children`(필수, `COMPONENT`만), `clipsContent`.
- `INSTANCE`: `componentId`(필수), `componentProperties`, `overrides`.

### 배치

- `absoluteBoundingBox`(`x`, `y`, `width`, `height`)는 모든 노드에 필수다. 뷰어는 이 값으로만 그린다(ADR-0008).
- `autoLayoutTrait`와 `layoutChildTrait`의 나머지 필드는 속성 패널에 보여주는 정보이고, `layout` 명령의 입력이다.
- 회전(`rotation`, `relativeTransform`)은 1차 범위가 아니다. 이 필드를 쓰면 오류다. Figma 가져오기는 회전된 노드를 만나면 버리지 않고 오류로 알린다.
- `layoutMode: GRID`는 1차 범위가 아니다.

### 칠·선·효과

| 객체 | 지원 | 필수 필드 |
|---|---|---|
| Paint `SOLID` | `color`, `visible`, `opacity`, `blendMode`, `boundVariables.color` | `color` |
| Paint `GRADIENT_LINEAR`·`RADIAL`·`ANGULAR`·`DIAMOND` | `gradientHandlePositions`(3개, 노드 정규화 좌표), `gradientStops[]`(`position`, `color`, `boundVariables.color`) | 둘 다 |
| Paint `IMAGE` | `scaleMode`(`FILL`·`FIT`·`TILE`·`STRETCH`), `imageRef`, `imageTransform`, `scalingFactor`, `rotation`(0·90·180·270) | `scaleMode`, `imageRef` |
| Effect `DROP_SHADOW`·`INNER_SHADOW` | `color`, `offset`, `radius`, `spread`, `visible`, `blendMode`, `showShadowBehindNode`, `boundVariables`(`color`·`radius`·`spread`·`offsetX`·`offsetY`) | `color`, `offset`, `radius` |
| Effect `LAYER_BLUR`·`BACKGROUND_BLUR` | `radius`, `visible`, `boundVariables.radius` | `radius` |

미지원(오류): Paint `EMOJI`·`VIDEO`·`PATTERN`, 이미지 `filters`, Effect `NOISE`·`TEXTURE`·`GLASS`, 점진 블러(`blurType: PROGRESSIVE`).

색은 Figma RGBA `{ r, g, b, a }`이고 각 채널이 0~1이다.

### 경로

`fillGeometry`·`strokeGeometry`의 각 항목은 `{ path, windingRule }`이다. `path`는 SVG 경로 문자열이고, 좌표의 원점(0,0)은 그 노드 `absoluteBoundingBox`의 좌상단이다. `windingRule`은 `NONZERO` 또는 `EVENODD`.

### 텍스트

`style`은 Figma REST `TypeStyle`의 부분집합이다.

- 필수: `fontFamily`, `fontWeight`, `fontSize`, `textAlignHorizontal`, `textAlignVertical`, `letterSpacing`(px), `lineHeightPx`, `lineHeightUnit`.
- 선택: `fontPostScriptName`, `fontStyle`, `italic`, `textCase`, `textDecoration`, `textAutoResize`(`NONE`·`HEIGHT`·`WIDTH_AND_HEIGHT`), `textTruncation`, `maxLines`, `lineHeightPercentFontSize`, `paragraphSpacing`, `paragraphIndent`, `boundVariables`.
- `lineHeightPx`는 `lineHeightUnit`과 상관없이 계산된 줄 높이(px)다. 뷰어는 이 값으로 그리고, 원래 단위는 속성 패널에 함께 보여준다.
- 텍스트 색은 노드의 `fills`다. `style`에는 `fills`를 쓰지 않는다.

여러 스타일이 섞인 텍스트:

- `characterStyleOverrides[i]`는 `characters`의 i번째 UTF-16 코드 단위(Figma와 같음)의 스타일 번호다. `0`은 `style`, 다른 값은 `styleOverrideTable`의 키다. 배열이 `characters`보다 짧으면 나머지는 `0`이다.
- `styleOverrideTable`의 각 항목은 `style`과 다른 필드만 담는다. 여기서는 `fills`를 쓸 수 있다(글자 범위의 색).

### 컴포넌트와 인스턴스

- `componentPropertyDefinitions`: 키는 Figma 속성 이름이고, `BOOLEAN`·`TEXT`·`INSTANCE_SWAP` 이름은 Figma가 붙이는 `#id` 접미사를 포함한다. 값은 `{ type, defaultValue, variantOptions?, preferredValues? }`.
  - `VARIANT`: `variantOptions` 필수, `defaultValue`는 문자열.
  - `BOOLEAN`: `defaultValue`는 불리언.
  - `preferredValues`는 `INSTANCE_SWAP`에만.
- `componentProperties`(인스턴스): `{ type, value, preferredValues?, boundVariables.value? }`. `BOOLEAN`이면 `value`는 불리언, 나머지는 문자열.
- `overrides[]`: `{ id, overriddenFields[] }`. Figma REST 형태다. 정보용이고, 저장된 하위 트리에는 override가 이미 적용되어 있다(ADR-0008).
- 인스턴스 하위 노드의 id는 Figma 인스턴스 id(`I<인스턴스 id>;<메인 노드 id>`)를 그대로 쓴다.
- 미지원(오류): `SLOT` 속성 타입.

### 인터랙션

Figma REST `Interaction` 형태다: `{ trigger, actions[] }`.

| 구분 | 지원 값 |
|---|---|
| trigger | `ON_CLICK`, `ON_HOVER`, `ON_PRESS`, `AFTER_TIMEOUT`(`timeout` ms 필수), `MOUSE_ENTER`·`MOUSE_LEAVE`(`delay` ms 필수) |
| action | `BACK`, `CLOSE`, `URL`(`url`), `NODE` |
| `NODE` action | `destinationId`, `navigation`(`NAVIGATE`·`OVERLAY`·`SWAP`·`SCROLL_TO`·`CHANGE_TO`), `transition`(`null` 허용, 키는 필수), `preserveScrollPosition`, `resetScrollPosition`, `resetInteractiveComponents`, `overlayRelativePosition` |
| transition | `DISSOLVE`·`SMART_ANIMATE`·`SCROLL_ANIMATE`(`duration`, `easing`), `MOVE_IN`·`MOVE_OUT`·`PUSH`·`SLIDE_IN`·`SLIDE_OUT`(+ `direction`, `matchLayers`) |
| easing | `EASE_IN`, `EASE_OUT`, `EASE_IN_AND_OUT`, `LINEAR`, `EASE_IN_BACK`, `EASE_OUT_BACK`, `EASE_IN_AND_OUT_BACK`, `GENTLE`, `QUICK`, `BOUNCY`, `SLOW`, `CUSTOM_CUBIC_BEZIER`(+ `easingFunctionCubicBezier`), `CUSTOM_SPRING`(+ `easingFunctionSpring`) |

미지원(오류): trigger `ON_DRAG`·`MOUSE_UP`·`MOUSE_DOWN`·`ON_KEY_DOWN`·`ON_KEY_UP`·`ON_MEDIA_*`, action `UPDATE_MEDIA_RUNTIME`·`SET_VARIABLE`·`SET_VARIABLE_MODE`·`CONDITIONAL`, 지난 방식의 단일 `action` 필드.

오버레이로 열리는 프레임의 표시 방식은 그 프레임의 `overlayPositionType`·`overlayBackground`·`overlayBackgroundInteraction`에 둔다.

## 토큰 바인딩

| 위치 | 키 |
|---|---|
| 노드 `boundVariables` | `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `visible`, `opacity`, `characters`, `itemSpacing`, `counterAxisSpacing`, `paddingLeft`·`Right`·`Top`·`Bottom`, `cornerRadius`, `topLeftRadius`·`topRightRadius`·`bottomLeftRadius`·`bottomRightRadius`, `strokeWeight`, `strokeTopWeight`·`Right`·`Bottom`·`Left`, 텍스트 필드(`fontFamily`, `fontStyle`, `fontWeight`, `fontSize`, `letterSpacing`, `lineHeight`, `paragraphSpacing`, `paragraphIndent`) |
| `style.boundVariables`, `styleOverrideTable[n].boundVariables` | 텍스트 필드 |
| Paint·gradient stop `boundVariables` | `color` |
| Effect `boundVariables` | 그림자: `color`, `radius`, `spread`, `offsetX`, `offsetY` / 블러: `radius` |
| `componentProperties[n].boundVariables` | `value` |

- 값은 언제나 DTCG 참조 문자열 하나다. Figma `VariableAlias` 객체가 아니다.
- 칠·선·효과의 바인딩은 노드 `boundVariables`의 `fills`·`strokes`·`effects` 배열이 아니라 각 Paint·Effect 객체에 둔다. 같은 사실을 두 곳에 두지 않기 위해서다.
- 바인딩된 필드에도 원래 값(예: Paint `color`)을 함께 둔다. 이 값은 Resolver 기본 컨텍스트에서 해석한 값이다. 뷰어는 현재 모드로 토큰을 해석해 그리고, 속성 패널은 토큰 이름, 해석값, 현재 모드를 함께 보여준다.

## 토큰과 Resolver

- 토큰 파일은 DTCG Format Module 2025.10이다. 색 `$value`는 `{ colorSpace, components, alpha?, hex? }`, 치수는 `{ value, unit: "px" | "rem" }`.
- 모드는 Resolver Module 2025.10의 `modifiers`로 정의한다. 예: `theme` modifier의 `contexts`가 `light`·`dark`이고 `default`가 `light`.
- Resolver `version`은 `"2025.10"`이다. Resolver 스펙 본문은 루트 표에 `2025-10-01`, 4.1.2절에 `2025-11-01`로 서로 다르게 적었다. 이 키트는 기계로 검사할 수 있는 DTCG 공식 스키마(`resolver.json`의 `version.const`)를 따른다.
- 공식 스키마는 커밋을 고정해 `schema/vendor/dtcg/`에 복사해 두었다(출처·라이선스: 그 디렉토리의 `README.md`).

### 지원 범위

`validate`는 DTCG의 일부만 해석한다. 해석하지 못하는 기능은 무시하지 않고 `token-unsupported` 오류로 알린다(ADR-0013).

| 영역 | 지원 | 오류(`token-unsupported`) |
|---|---|---|
| 토큰 파일 | 토큰, 그룹, 그룹 `$type` 상속(같은 파일 안), `$description`, `$extensions`, `$deprecated`. 별칭은 `$value` 전체이거나 복합 값의 하위 필드·배열 항목이 중괄호 참조인 경우 | 토큰의 `$ref`, 값 안의 `{ "$ref": ... }`, 그룹 `$extends`, `$root` |
| Resolver | `sets.<name>.sources[]`와 `modifiers.<name>.contexts.<ctx>[]`의 `{ "$ref": "<파일>" }` 또는 `{ "$ref": "#/sets/<name>" }`. `resolutionOrder[]`의 `{ "$ref": "#/sets/<name>" }` 또는 `{ "$ref": "#/modifiers/<name>" }` | 인라인 토큰 소스, `resolutionOrder`의 인라인 set·modifier, 위 형태가 아닌 `$ref`(URL, `tokens/` 밖 경로, `#/sets/x/...`처럼 더 깊은 포인터) |

- 파일을 가리키는 `$ref`는 `tokens/` 안의 파일 이름 하나다. `.tokens.json`으로 끝나고 그 앞에 이름이 있으며, 경로 구분자(`/`, `\`), `..`, `:`, `#`를 담지 않는다(예: `base.tokens.json`, `Base.tokens.json`). 로더는 `.tokens.json`으로 끝나는 이름을 모두 읽지만, 이 문자를 담은 파일은 `$ref`로 가리킬 수 없다. 그 밖의 값은 `token-unsupported`, 형태는 맞는데 파일이 없으면 `resolver`다.
- 범위는 필요할 때 하나씩 연다. 범위 밖 기능을 쓰는 데이터가 생기면 이 표와 `cli/src/tokens.ts`를 함께 고친다.

### 해석 방법

해석은 `cli/src/tokens.ts`가 하고, 결과는 `ValidSource`마다 한 번 계산해 캐시한다. 이 모듈은 진단을 만들지 않고 결과와 문제 목록을 돌려준다. 진단은 `cli/src/token-rules.ts`의 규칙이 만든다.

1. 토큰 파일마다 토큰 목록을 만든다: 경로(`color.primary`), `$value`, 실효 `$type`, 파일, 포인터.
2. Resolver의 set 소스를 파일 목록으로 펼친다. 토큰 파일은 `resolutionOrder`가 닿는 set·컨텍스트에 들어 있을 때만 "쓰인다"고 본다.
3. 컨텍스트 조합은 `resolutionOrder`에 나오는 modifier의 컨텍스트 곱집합이다. modifier가 없으면 빈 조합 하나다.
4. 조합마다 `resolutionOrder` 순으로 토큰을 경로 기준으로 덮어쓴다. 뒤에 온 것이 이긴다.
5. 조합마다 별칭을 따라간다. 별칭만 있고 `$type`이 없는 토큰은 대상의 `$type`을 쓴다.
6. 기본 컨텍스트는 각 modifier의 `default`로 이루어진 조합이다.

한 위치(규칙·파일·포인터)는 조합이 몇 개든 진단 하나만 낸다. 메시지는 처음 실패한 조합(3의 순서)의 것이고, 그 조합을 뒤에 적는다(예: `token not found: {color.accent} (theme=dark)`). 검사한 모든 조합에서 같은 메시지로 실패했을 때만 조합을 적지 않는다. 조합마다 메시지가 다르면(한 조합에서는 대상이 없고 다른 조합에서는 `$type`이 다름) 처음 실패한 조합의 메시지만 남는다.

### 바인딩 위치의 허용 타입

| 바인딩 키 | 허용 `$type` |
|---|---|
| Paint·gradient stop·Effect `color` | `color` |
| 치수 키(`width`, `height`, `minWidth` 등, `itemSpacing`, `counterAxisSpacing`, `padding*`, `cornerRadius`, `*Radius`, `strokeWeight`, `stroke*Weight`, `fontSize`, `letterSpacing`, `paragraphSpacing`, `paragraphIndent`, Effect `radius`·`spread`·`offsetX`·`offsetY`) | `dimension`, `number`(px로 읽음) |
| `lineHeight` | `dimension`만. DTCG의 줄 높이 `number`는 배수라서 px로 읽으면 뜻이 바뀐다. |
| `opacity` | `number` |
| `fontFamily` | `fontFamily` |
| `fontWeight` | `fontWeight`, `number` |
| `fontStyle`, `characters`, `visible`, `componentProperties[n].boundVariables.value` | 없음. DTCG 2025.10에 문자열·불리언 타입이 없어 해석값의 뜻을 정할 수 없다. 스키마는 이 키를 허용하지만 `token-binding`이 오류로 막는다. DTCG가 타입을 더하면 규칙만 푼다. |

### 원래 값과 해석값 비교

- 원래 값은 바인딩 위치에 따라 정해진다. 노드 `width`·`height`는 `absoluteBoundingBox`, 모서리별 반지름은 `rectangleCornerRadii`, 모서리별 선 두께는 `individualStrokeWeights`, 텍스트 키는 `style`(`lineHeight`는 `lineHeightPx`, `styleOverrideTable` 항목은 없으면 노드 `style`), Effect `offsetX`·`offsetY`는 `offset`이다. 나머지는 같은 이름의 필드다(`cli/src/bindings.ts` `collectBindings`).
- 원래 값이 데이터에 없으면 오류다. Figma 기본값으로 채워 비교하지 않는다.
- 비교는 기본 컨텍스트에서만 한다. 다른 컨텍스트의 문제는 `token-binding`이 보고한다.
- `color`: `colorSpace`가 `srgb`일 때만 비교한다. 채널 오차는 8비트 반올림 이내(`1/510`)다. 다른 색공간이나 `"none"` 성분은 비교할 수 없는 값으로 오류다.
- `dimension`: `unit`이 `px`일 때만 비교한다. `rem`은 기준값이 정해지지 않아 오류다.
- `number`: 그대로 비교한다. 숫자 허용 오차는 `1e-6`이다.
- `fontFamily`: 배열이면 첫 항목과 비교한다.
- `fontWeight`: 문자열은 DTCG Format 표의 숫자로 바꿔 비교한다.

## Figma와 다른 점

| 필드 | Figma | 이 키트 | 이유 |
|---|---|---|---|
| `boundVariables` 값 | `VariableAlias`(변수 id) | DTCG 참조 문자열 | 토큰 원본이 DTCG 파일이다(ADR-0003, ADR-0004) |
| 노드 `boundVariables.fills`·`strokes`·`effects` | 있음 | 없음, Paint·Effect 객체에만 | 같은 바인딩을 두 곳에 두지 않는다 |
| Paint `imageRef` | 이미지 해시 | `design/assets/` 기준 상대 경로 | 이미지 원본이 저장소 파일이다. `..`와 절대 경로는 오류 |
| 오버레이 필드 | 플러그인 API에만 있음 | 플러그인 API 이름 그대로 `FRAME`에 | REST에 해당 필드가 없다 |
| `COMPONENT`·`COMPONENT_SET`의 `description`·`documentationLinks` | REST는 파일의 `components` 맵에 둠 | 노드에 둠(플러그인 API와 같음) | 컴포넌트 파일 하나로 완결된다 |

## 스키마 밖에서 `validate`가 검사할 것

JSON Schema는 파일 하나만 본다. 아래는 파일 사이 규칙이라 CLI `validate`(#6)가 검사한다.
괄호 안은 진단의 `rule` 값이다. 규칙은 로드·스키마 오류가 없을 때만 돈다(`cli/src/structure.ts` `structureRules`).

1. `pages[].screens[]`마다 `screens/<id>.json`이 있고, `screens/`의 파일은 모두 어느 페이지에 들어 있다. 한 화면은 한 페이지에만 들어간다. (`screen-files`)
2. 노드 id가 모든 화면·컴포넌트에서 유일하다. (`node-id`)
3. `flowStartingPoints[].nodeId`가 그 페이지 화면의 루트 `FRAME` id다. (`flow-start`)
4. `NODE` action의 `destinationId`가 있는 노드다. `NAVIGATE`·`OVERLAY`·`SWAP`이면 화면 루트 `FRAME`이다. (`destination`)
5. `INSTANCE.componentId`가 `components/`의 `COMPONENT` id다. 파일 루트 `COMPONENT`이거나 루트 `COMPONENT_SET`의 variant다. (`component-ref`)
6. `INSTANCE.componentProperties`의 키와 타입이 메인 컴포넌트(variant면 그 `COMPONENT_SET`)의 `componentPropertyDefinitions`와 맞다. `VARIANT` 값은 `variantOptions` 안에 있다. 정의된 속성을 인스턴스가 생략하는 것은 오류가 아니다(생략은 기본값). (`component-props`)
7. `overrides[].id`가 그 인스턴스 하위 트리의 노드다. 인스턴스 자신도 포함한다. (`override-id`)
8. 모든 토큰 참조가 Resolver의 모든 컨텍스트 조합에서 해석된다. 참조한 토큰의 `$type`이 바인딩 위치와 맞는다(Paint `color` → `color`, 치수 필드 → `dimension` 또는 `number`, `fontFamily` → `fontFamily` 등). (`token-binding`)
9. 바인딩된 필드의 원래 값이 Resolver 기본 컨텍스트의 해석값과 같다. (`token-value`)
10. 토큰의 `$value`가 그룹에서 상속된 `$type`에 맞다. DTCG 공식 스키마는 토큰 자신에 적힌 `$type`만 검사하고 그룹에서 상속된 `$type`은 검사하지 않는다. (`token-type`)
11. `characterStyleOverrides`의 길이가 `characters`의 UTF-16 길이 이하이고, 0이 아닌 값마다 `styleOverrideTable`에 키가 있다. (`text-style`)
12. `imageRef` 파일이 `design/assets/`에 있다. 노드 `fills`·`strokes`와 `styleOverrideTable`의 `fills`를 본다. 경로는 대소문자까지 정확히 같아야 한다. (`image-ref`)
13. 자식의 `absoluteBoundingBox`가 부모 밖으로 나가는 것은 오류가 아니다(Figma에서도 가능). 검사하지 않는다.

8–10은 아래 규칙과 함께 `cli/src/token-rules.ts` `tokenRules`에 등록되어 있다. 규칙은 이 순서로 돌고, 한 문제는 한 규칙만 보고한다.

| `rule` | 검사 |
|---|---|
| `token-unsupported` | "지원 범위" 밖 기능 |
| `resolver` | 토큰 파일이 있는데 `tokens/resolver.json`이 없음(오류 위치는 `tokens/resolver.json`). `$ref` 파일이나 `#/sets/x`·`#/modifiers/x` 대상이 없음. set 순환. `resolutionOrder`에 같은 modifier가 두 번. modifier의 `default`가 없거나 `contexts`의 키가 아님. `resolutionOrder`가 닿지 않는 토큰 파일 |
| `token-path` | 한 조합에서 같은 경로가 토큰이면서 다른 토큰의 상위 그룹 |
| `token-type` (10) | 실효 `$type`이 없는데 `$value`가 별칭도 `{ "$ref": ... }` 객체도 아님. 상속된 `$type`으로 `$value`가 DTCG 값 모양에 맞지 않음(자신의 `$type`은 파일 스키마가 검사한다) |
| `token-alias` | 별칭이 어떤 조합에서 해석되지 않음. 순환. 대상의 `$type`이 그 자리의 기대 타입과 다름 |
| `token-binding` (8) | 바인딩 참조 자신의 대상이 어떤 조합에서 없음. 대상 `$type`이 바인딩 위치와 맞지 않음. DTCG 타입이 없는 바인딩 키. 순환, `$type` 없는 대상, 연쇄 중간의 깨진 토큰은 `token-alias`·`token-type`에 맡긴다 |
| `token-value` (9) | 바인딩된 필드의 원래 값이 없음. 기본 컨텍스트의 해석값과 다름. 비교할 수 없는 해석값 |

- `token-type`은 토큰 하나에 대해 Ajv 오류를 모두 보고한다. 파일 스키마 검사와 같다. 그룹에서 상속된 `$type`은 상속된 `$type`을 넣은 사본을 DTCG 토큰 검증기(`cli/src/schemas.ts` `validateDtcgToken`)로 검사한다. `$value`가 `{ "$ref": ... }` 객체인 토큰은 별칭처럼 `$type` 없음을 보고하지 않는다. `$extends`가 있는 그룹 아래 토큰은 실효 `$type`을 알 수 없어 검사하지 않는다. 두 경우 모두 `token-unsupported`가 원인을 보고한다.
- `resolver`는 `resolutionOrder`가 닿지 않는 set·modifier의 오류(없는 `default` 포함)도 보고한다. 토큰 파일은 `resolutionOrder`가 닿아야 "쓰인다"고 본다. 따라갈 수 없는 소스나 `resolutionOrder` 항목(없는 파일·set·modifier, 지원하지 않는 `$ref`, 인라인 항목)이 하나라도 있으면 안 쓰인 파일 검사를 건너뛴다. 그 항목이 가리켰을 파일이 "안 쓰임"으로 다시 보고되지 않게 한다.
- `token-alias`는 병합에서 가려진 정의까지 모두 검사한다. 순환은 멤버마다 보고한다. 깨진 토큰은 자신의 별칭이 깨진 자리에서만 보고한다.
- `token-unsupported`·`resolver`·`token-path` 오류가 있으면 `token-alias`·`token-binding`·`token-value`는 돌지 않는다. 지원하지 않는 기능이 공급했을 토큰이 "없음"으로 다시 보고되는 것을 막는다. `token-type`은 파일 단위라 돈다.
- `token-binding`·`token-value`는 해석 연쇄에 `token-type`이나 `token-alias`가 보고한 정의가 있는 바인딩을 건너뛴다.
- 토큰 파일도 바인딩도 없으면 토큰 규칙은 아무것도 보고하지 않는다. 바인딩이 있는데 토큰 파일이 없으면 `token-binding`이 "미해석"으로 보고한다.

## 스키마 버전

`schemaVersion`은 정수이고 스키마를 바꿀 때마다 1씩 올린다. 필드를 더하는 변경도 올린다. 필드가 닫혀 있어 이전 키트는 새 필드를 오류로 보기 때문이다. 버전 사이 변환은 `migrate`(#22)가 맡는다. 노드 타입·필드 지원을 넓히는 일(회전, `GRID`, `SLOT` 등)도 이 절차를 따른다.
