# DTCG 2025.10 JSON Schema (vendored)

Design Tokens Community Group의 공식 JSON Schema 소스를 그대로 복사했다. 내용은 고치지 않았다.

| 항목 | 값 |
|---|---|
| 출처 | https://github.com/design-tokens/community-group/tree/main/schemas/src/2025.10 |
| 커밋 | `882ebd6716abef9a46d8ef5fb12e82009d6cee2e` |
| 라이선스 | [W3C 3-clause BSD License](https://www.w3.org/Consortium/Legal/2008/03-bsd-license.html) (저장소 `LICENSE.md`: "Contributions to Test Suites and Other Software") |
| JSON Schema 초안 | draft-07 |

## 왜 복사했나

- `https://www.designtokens.org/schemas/2025.10/resolver.json`은 게시되어 있지만, 그 안의 `$ref`(`resolver/set.json` 등)는 게시되어 있지 않다(HTTP 404). URL로는 Resolver를 검증할 수 없다.
- 검증이 네트워크에 기대지 않고, 스키마가 바뀌어도 결과가 그대로여야 한다. 그래서 커밋을 고정해 복사한다.

각 파일의 `$id`는 원래 URL(`https://www.designtokens.org/schemas/2025.10/...`)이다. 검증기는 이 디렉토리의 파일을 모두 등록한 뒤 `format.json`과 `resolver.json`을 쓴다.

## 갱신

같은 경로의 새 커밋에서 다시 복사하고 위 커밋 값을 바꾼다. 스펙 버전이 바뀌면(`2025.10` → 다음 버전) 새 디렉토리를 만들고 `schemaVersion`을 올린다.
