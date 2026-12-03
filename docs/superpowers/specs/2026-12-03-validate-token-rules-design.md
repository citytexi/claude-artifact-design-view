# CLI 3/3 — validate 토큰 해석 규칙 (#32)

상위 이슈 #6. 선행: #30(`54a97c0`), #31(`540a1dd`).
관련 문서: ADR-0004, ADR-0013, ADR-0014 / `docs/architecture/data-schema.md`("토큰 바인딩", "토큰과 Resolver", "스키마 밖에서 `validate`가 검사할 것" 8–10).

## 의도

토큰 참조가 틀린 데이터가 `validate`를 통과하면 뷰어가 다른 값을 그린다. 모드별 값이 정확해야 디자인 시스템 뷰(#12)와 속성 패널(#11)을 믿을 수 있다. 이 단계는 DTCG Resolver 2025.10을 해석하는 모듈을 만들고, 그 위에 data-schema.md의 규칙 8–10을 `validate`에 더한다. 머지되면 #6을 닫는다.

## 목표

- Resolver 해석: `sets`, `modifiers`, `resolutionOrder`, 중괄호 별칭(`{a.b}`) 연쇄, 순환 참조 오류.
- 규칙 8: 모든 바인딩 참조가 Resolver의 모든 컨텍스트 조합에서 해석되고, 참조한 토큰의 `$type`이 바인딩 위치와 맞는다.
- 규칙 9: 바인딩된 필드의 원래 값이 Resolver 기본 컨텍스트의 해석값과 같다.
- 규칙 10: 토큰의 `$value`가 그룹에서 상속된 `$type`에 맞다.
- 규칙마다 통과·실패 테스트.

## 비목표

- 해석값을 build payload에 넣기. 넣으면 뷰어(#7)가 읽는 계약이 바뀐다. 뷰어가 필요할 때 #7에서 정한다. payload는 지금처럼 `tokens`(파일 이름 → 내용)와 `resolver`만 담는다.
- 뷰어의 모드 전환, 속성 패널 표시.
- 아래 "지원 범위" 밖의 DTCG 기능 해석.

## 반목표 (돌아가도 실패인 것)

- 해석할 수 없는 DTCG 기능을 무시하고 통과시키는 것. 모르는 것은 오류다(ADR-0013).
- 한 컨텍스트 조합에서만 깨지는 참조를 놓치는 것.
- 같은 문제를 규칙 여러 개가, 또는 컨텍스트 조합마다 반복해 보고하는 것.
- 출력이 객체 키 나열 순서 외의 요인(실행 시점, 파일 시스템 순서)에 따라 달라지는 것.

## 제약

- 규칙 형식은 #31과 같다: `ValidationRule = (src: ValidSource) => Diagnostic[]`, `rules` 배열에 등록(`cli/src/validate.ts`). 규칙은 로드·스키마 오류가 없을 때만 돈다.
- 진단은 `Diagnostic {file, pointer, message, rule}`. `pointer`는 그 파일 안의 JSON Pointer이고 `pointer()`(`cli/src/model.ts`)로 만든다.
- 한 문제는 한 규칙만 보고한다. 다른 규칙이 보고할 문제는 건너뛴다.
- 타입은 손으로 쓰고 규칙이 읽는 필드만 둔다(ADR-0014).
- 새 의존성 없음. DTCG 값 모양 검사는 이미 등록된 Ajv DTCG 스키마를 쓴다.

## 접근 방법

| 안 | 내용 | 판단 |
|---|---|---|
| A. DTCG 전체 지원 | `$ref`(JSON Pointer 속성 참조), 그룹 `$extends`, `$root`, Resolver 인라인 set·modifier·소스까지 해석 | 외부 DTCG 파일을 그대로 받는다. 해석기와 경우의 수가 크고, 지금 이 기능을 쓰는 데이터가 없다. |
| **B. 부분 지원 + 나머지 오류** | 아래 "지원 범위"만 해석하고, 나머지는 `token-unsupported` 오류 | **선택(사용자).** ADR-0013의 "모르는 것은 버리지 않고 오류"와 같다. 잘못 해석한 값이 조용히 통과하지 않는다. 범위는 필요할 때 하나씩 연다. |

## 지원 범위

토큰 파일:

- 토큰(`$value`가 있는 객체), 그룹, 그룹 `$type` 상속, `$description`, `$extensions`, `$deprecated`.
- 별칭: `$value` 전체가 중괄호 참조(`"{color.primary}"`)인 경우, 그리고 복합 값(shadow, border, typography, gradient, transition, strokeStyle 등) 안의 하위 필드·배열 항목이 중괄호 참조인 경우.
- 오류(`token-unsupported`): 토큰의 `$ref`, 값 안의 `{ "$ref": ... }` 객체(JSON Pointer 참조), 그룹 `$extends`, `$root`.

Resolver:

- `sets.<name>.sources[]`: `{ "$ref": "<파일>" }`(`tokens/` 기준 상대 경로, 예: `base.tokens.json`) 또는 `{ "$ref": "#/sets/<name>" }`.
- `modifiers.<name>.contexts.<ctx>[]`: 위와 같은 두 형태.
- `resolutionOrder[]`: `{ "$ref": "#/sets/<name>" }` 또는 `{ "$ref": "#/modifiers/<name>" }`.
- 오류(`token-unsupported`): 인라인 토큰 소스, `resolutionOrder`의 인라인 set·modifier, 위 형태가 아닌 `$ref`(URL, `tokens/` 밖 경로, `#/sets/x/...`처럼 더 깊은 포인터).

## 해석 방법

1. **토큰 파일 평탄화.** 파일마다 트리를 돌며 토큰 목록을 만든다: 경로(`color.primary`), `$value`, 실효 `$type`(자신의 것, 없으면 가장 가까운 상위 그룹의 것), 파일, `$value`의 JSON Pointer. 그룹 상속은 같은 파일 안에서만 한다(DTCG와 같다).
2. **소스 펼치기.** set의 소스를 파일 목록으로 펼친다. `#/sets/x`는 그 set의 펼친 목록으로 바꾼다. set 사이 순환은 `resolver` 오류. `resolutionOrder`가 닿지 않는 set·modifier도 펼치고 `resolver` 오류를 보고한다. 다만 토큰 파일이 "쓰인다"는 것은 `resolutionOrder`에서 닿는 set·컨텍스트에 들어 있다는 뜻이다. 그래서 모든 토큰 파일이 적어도 한 조합에 들어가고, 모든 토큰이 해석 검사를 받는다. *(내 판단)*
3. **컨텍스트 조합.** `resolutionOrder`에 나오는 modifier의 컨텍스트 곱집합이다. 순서는 `resolutionOrder`의 modifier 순, 각 modifier 안에서는 `contexts`의 키 순. modifier가 없으면 조합은 하나(빈 조합)다.
4. **병합.** 조합마다 `resolutionOrder`를 앞에서부터 돌며 펼친 파일들의 토큰을 경로 기준으로 덮어쓴다. 뒤에 온 것이 이긴다. 결과는 조합별 "경로 → 토큰(정의 위치 포함)" 맵과 그 조합에 들어간 파일 목록이다. 한 조합 안에서 어떤 경로가 한 파일에서는 토큰이고 다른 파일에서는 그 아래에 토큰이 있는 그룹이면(`color.primary`와 `color.primary.hover`) 병합 결과가 올바른 DTCG가 아니다. 이것은 `token-path` 오류다.
5. **별칭 해석.** 조합별 맵에서 별칭을 따라간다. 검사 대상은 이긴 정의만이 아니라 그 조합에 들어간 파일의 모든 정의다. 덮어써진 정의의 별칭도 그 조합의 병합 맵으로 해석한다. 그래야 모든 조합에서 가려진 정의 안의 깨진 별칭도 잡힌다. *(내 판단)* 대상이 없으면 미해석, 다시 돌아오면 순환이다. 별칭만 있고 `$type`이 없는 토큰은 대상 토큰의 `$type`을 쓴다(DTCG와 같다).
6. **기본 컨텍스트.** 각 modifier의 `default`로 이루어진 조합. 규칙 9가 쓴다.

해석 결과는 `ValidSource`마다 한 번 계산해 캐시한다(`structure.ts` `indexOf`와 같은 `WeakMap` 방식).

## 규칙과 `rule` 값

규칙은 아래 순서로 서로를 막는다. 앞 규칙이 문제를 보고한 대상은 뒤 규칙이 건너뛴다.

| `rule` | 검사 | 진단 위치 |
|---|---|---|
| `token-unsupported` | "지원 범위" 밖 기능 | 그 기능이 있는 파일·포인터 |
| `resolver` | 토큰 파일이 있는데 `tokens/resolver.json`이 없음 / `$ref` 파일이 없음 / `#/sets/x`·`#/modifiers/x` 대상 없음 / set 순환 / `resolutionOrder`에 같은 modifier가 두 번 / modifier의 `default`가 없거나 `contexts`의 키가 아님 / 어떤 set·컨텍스트에서도 쓰이지 않는 토큰 파일 | `resolver.json`의 해당 `$ref`·`default`, 또는 쓰이지 않는 토큰 파일의 `''` |
| `token-path` | 한 조합에서 같은 경로가 토큰이면서 다른 토큰의 상위 그룹 | 뒤에 병합된 쪽 파일의 토큰 포인터 |
| `token-type` (10) | 실효 `$type`이 없는데 `$value`가 별칭도 아님 / 상속된 `$type`으로 `$value`가 DTCG 값 모양에 맞지 않음 | 토큰 파일의 토큰 포인터 또는 Ajv가 준 하위 포인터 |
| `token-alias` | 토큰 값 안의 별칭이 어떤 조합에서 해석되지 않음 / 순환 / 대상의 `$type`이 그 자리의 기대 타입과 다름 | 별칭이 적힌 토큰 파일·포인터 |
| `token-binding` (8) | 바인딩 참조가 어떤 조합에서 해석되지 않음 / 대상 `$type`이 바인딩 위치와 맞지 않음 / DTCG 타입이 없는 바인딩 키 | 바인딩이 적힌 화면·컴포넌트 파일의 `boundVariables/<key>` 포인터 |
| `token-value` (9) | 바인딩된 필드의 원래 값이 없음 / 기본 컨텍스트의 해석값과 다름 / 비교할 수 없는 해석값 | 같은 바인딩 포인터 |

- 토큰 파일이 하나도 없고 바인딩도 없으면 모든 토큰 규칙이 아무것도 보고하지 않는다. 바인딩이 있는데 토큰 파일이 없으면 `token-binding`이 "미해석"으로 보고한다.
- `token-unsupported`·`resolver`·`token-path` 오류가 하나라도 있으면 `token-alias`·`token-binding`·`token-value`는 돌지 않는다. 지원하지 않는 기능(인라인 소스, `$extends`, `$root` 등)은 어떤 토큰이 있는지를 바꾸므로, 그대로 돌면 그 기능이 공급했을 토큰이 "없음"으로 다시 보고된다. `token-type`은 파일 단위라 돈다. *(내 판단)*
- 조합에 따라 결과가 다른 문제는 처음 실패한 조합(3의 순서)을 메시지에 적고 한 번만 보고한다. 예: `token not found: {color.accent} (theme=dark)`. 검사한 모든 조합에서 실패하면 조합을 적지 않는다. "검사한 조합"은 토큰 정의라면 그 파일이 들어간 조합, 바인딩이라면 모든 조합이다.
- 별칭 대상 토큰 자체가 깨졌으면(그 토큰이 `token-alias`·`token-type`로 보고됨) 그 토큰을 참조하는 바인딩은 건너뛴다.

### 규칙 10: 상속된 `$type` 검사

토큰에 `$type`이 없고 상위 그룹에서 상속받으면, 토큰 객체에 상속된 `$type`을 넣은 사본을 DTCG `format/token.json` 검증기로 다시 검사한다. 공식 스키마와 같은 기준이라 값 모양 규칙을 두 번 쓰지 않는다. 오류 메시지·포인터 정리는 `cleanErrors`(`cli/src/schemas.ts`)를 그대로 쓰고, 포인터 앞에 토큰의 포인터를 붙인다. 이를 위해 `schemas.ts`가 DTCG 토큰 하나를 검증하는 함수를 내보낸다.

### 별칭 자리의 기대 타입

`$value` 전체가 별칭이면 기대 타입은 토큰의 실효 `$type`이다. 복합 값 안이면 DTCG Format 2025.10의 하위 필드 타입이다:

| 복합 타입 | 하위 필드 → 기대 타입 |
|---|---|
| `border` | `color` → color, `width` → dimension, `style` → strokeStyle |
| `shadow`(객체 또는 배열 항목) | `color` → color, `offsetX`·`offsetY`·`blur`·`spread` → dimension; 배열 항목 전체 별칭 → shadow |
| `typography` | `fontFamily` → fontFamily, `fontSize`·`letterSpacing` → dimension, `fontWeight` → fontWeight, `lineHeight` → number |
| `gradient` | 항목 `color` → color, `position` → number; 항목 전체 별칭 → gradient |
| `transition` | `duration`·`delay` → duration, `timingFunction` → cubicBezier |
| `strokeStyle` | `dashArray[]` → dimension |
| `cubicBezier` | 좌표 별칭 → number |

### 규칙 8: 바인딩 위치의 허용 타입

| 바인딩 키 | 허용 `$type` |
|---|---|
| Paint·gradient stop·Effect `color` | `color` |
| `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `itemSpacing`, `counterAxisSpacing`, `padding*`, `cornerRadius`, `*Radius`, `strokeWeight`, `stroke*Weight`, `fontSize`, `letterSpacing`, `paragraphSpacing`, `paragraphIndent`, Effect `radius`·`spread`·`offsetX`·`offsetY` | `dimension`, `number`(px로 읽음) |
| `lineHeight` | `dimension`만. DTCG에서 줄 높이 `number`는 배수(1.5)라서 px로 읽으면 뜻이 바뀐다. *(내 판단)* |
| `opacity` | `number` |
| `fontFamily` | `fontFamily` |
| `fontWeight` | `fontWeight`, `number` |
| `fontStyle`, `characters`, `visible`, `componentProperties[n].boundVariables.value` | 없음: `token-binding` "DTCG에 맞는 타입이 없는 바인딩" 오류 |

마지막 줄은 스키마가 허용하는 키를 규칙이 막는 것이다. DTCG 2025.10에 문자열·불리언 타입이 없어 해석값의 뜻을 정할 수 없기 때문이다. 스키마에서 키를 빼는 대신 규칙으로 막는 이유: 스키마는 Figma `boundVariables` 키를 그대로 따르고(ADR-0003), DTCG가 타입을 더하면 규칙만 풀면 된다. *(내 판단)*

### 규칙 9: 원래 값 위치와 비교

바인딩 위치별 원래 값:

| 바인딩 | 원래 값 |
|---|---|
| 노드 `width`·`height` | `absoluteBoundingBox.width`·`height` |
| 노드 `minWidth` 등, `itemSpacing`, `counterAxisSpacing`, `padding*`, `cornerRadius`, `strokeWeight`, `opacity` | 노드의 같은 이름 필드 |
| 노드 `topLeftRadius`·`topRightRadius`·`bottomRightRadius`·`bottomLeftRadius` | `rectangleCornerRadii[0]`·`[1]`·`[2]`·`[3]` |
| 노드 `strokeTopWeight` 등 | `individualStrokeWeights.top` 등 |
| 노드·`style` 텍스트 키 | `style`의 같은 이름 필드. `lineHeight`는 `lineHeightPx` |
| `styleOverrideTable[n]` 텍스트 키 | 그 항목의 필드, 없으면 노드 `style`의 필드 |
| Paint·gradient stop `color` | 그 객체의 `color` |
| Effect `color`, `radius`, `spread` | 그 Effect의 같은 필드 |
| Effect `offsetX`·`offsetY` | `offset.x`·`offset.y` |

- 원래 값이 데이터에 없으면 `token-value` 오류다. Figma 기본값으로 채워 비교하지 않는다. data-schema.md가 "바인딩된 필드에도 원래 값을 함께 둔다"고 정했다. *(내 판단: 기본값 대체는 "값 없음"을 "기본값"으로 바꾸는 일이라 하지 않는다)*
- 비교 방법:
  - `color`: `colorSpace`가 `srgb`일 때만 비교한다. 채널마다 `|토큰 component − Figma r/g/b| ≤ 1/510`(8비트 반올림 오차 이내), `alpha`(없으면 1)와 `a`도 같은 허용 오차. 다른 색공간이나 `"none"` 성분은 "비교할 수 없는 해석값" 오류.
  - `dimension`: `unit`이 `px`일 때 `value`와 비교한다. `rem`은 px 기준값이 정해지지 않아 "비교할 수 없는 해석값" 오류.
  - `number`: 그대로 비교.
  - 숫자 비교 허용 오차: `1e-6`.
  - `fontFamily`: 문자열이면 그대로, 배열이면 첫 항목과 비교.
  - `fontWeight`: 숫자는 그대로, 문자열은 DTCG Format 표의 숫자로 바꿔 비교(`thin`·`hairline` 100, `extra-light`·`ultra-light` 200, `light` 300, `normal`·`regular`·`book` 400, `medium` 500, `semi-bold`·`demi-bold` 600, `bold` 700, `extra-bold`·`ultra-bold` 800, `black`·`heavy` 900, `extra-black`·`ultra-black` 950).
- 메시지는 두 값을 모두 적는다. 예: `value 16 does not match {space.md} = 12px (default context theme=light)`.

## 코드 위치

| 파일 | 내용 |
|---|---|
| `cli/src/model.ts` | `boundVariables`(노드, `style`, `styleOverrideTable` 항목, Paint, gradient stop, Effect, `componentProperties`), `style`, `effects`, Effect 타입, 배치 필드, DTCG 토큰·Resolver 타입. `ValidSource.tokens[].data`와 `resolver.data`의 타입을 정한다. |
| `cli/src/tokens.ts` (새 파일) | 평탄화, 소스 펼치기, 조합, 병합, 별칭 해석. 진단을 만들지 않고 결과와 문제 목록을 돌려준다. |
| `cli/src/token-rules.ts` (새 파일) | 위 표의 규칙 7개와 `tokenRules` 배열. `rules = [...structureRules, ...tokenRules]`. |
| `cli/src/schemas.ts` | DTCG 토큰 하나를 검증하는 함수 공개(규칙 10). |
| `docs/architecture/data-schema.md` | 8–10에 `rule` 값 추가, 새 규칙(`token-unsupported`, `resolver`, `token-path`, `token-alias`)과 "지원 범위"·비교 방법 기록. |

## 테스트

- 모든 토큰 규칙과 구조 규칙을 통과하는 fixture `cli/test/fixtures/tokens/`를 새로 만든다. `references`에 더하지 않는 이유: 구조 규칙 테스트의 기대 포인터가 바뀌지 않게 한다. *(내 판단)* 내용: `theme`(light·dark, default light) modifier, 파일 3개 이상(base, light, dark), 그룹 `$type` 상속, 별칭 연쇄, 복합 값 안 별칭, 다섯 바인딩 위치 모두.
- 변형은 `structure.test.ts`의 `variant` 방식(사본 하나를 읽어 고쳐 쓰기).
- 규칙마다 실패 사례: 위 표의 각 경우를 하나 이상. 조합 하나에서만 깨지는 경우, 순환, 상속 `$type` 불일치, rem·비 srgb 비교 불가, 원래 값 없음, 차단된 바인딩 키를 포함한다.
- `references`·`valid` fixture가 계속 모든 규칙을 통과하는지 확인한다. `valid`는 토큰 파일과 resolver가 있고 바인딩이 없다.

## 빌더에게 맡기는 것

- 모듈 안의 함수 나누기, 캐시 구조, 메시지 문구(위 예시의 정보는 담는다).
- fixture의 구체적인 토큰 이름과 값.
