# AIFFEL Campus Agent Code Review Templete
- 개발자 : 조정표
- 리뷰어 : 신재욱

# ART(Agent Review Template)
> 리뷰 대상: `jay-cho-review1` (커밋 `20425ab`, 「나만의 크리스마스 트리」 미니게임 6종)
> 체크 표시는 리뷰어가 해당 항목을 검토했다는 뜻이고, 결과는 각 항목의 **판정**에 적었다. (○ 충족 / △ 부분 충족 / ✕ 미충족)

[x]  **1. 원하는 기능이 의도한 대로 동작하나요?**
- 요청(프롬프트)한 기능이 정상적으로 구현되었는지?
- 실제 실행 화면/결과물을 캡처하여 근거로 첨부

**판정: △ 부분 충족** — 첫 플레이는 인트로부터 결과·저장까지 끝까지 동작한다. 하지만 '다시 하기' 이후 탭이 중복 처리되고, 눈송이 받기 점수 계산에 오류가 있다.

확인 방법: headless Chrome(모바일 화면 390×844)에서 자동 플레이 스크립트로 인트로 → 게임 6종 → 결과 → 저장 → 공유 → 다시 하기를 실제 클릭 이벤트로 진행하고 화면을 캡처했다.

| PRD 목표 | 결과 | 근거 |
|---|---|---|
| 6개 미니게임 완주 흐름 | ○ 중간 이탈 없이 결과 화면 도달 | 그림 2~9 |
| 점수에 따라 트리 외형 변화 | ○ 별·종·캔디케인·선물·오너먼트·전구가 점수대로 그려짐 | 그림 9 |
| 이미지 저장 | ○ `my-christmas-tree.png` 다운로드 생성 | 그림 10 |
| 공유 | △ `navigator.share` 호출까지 확인. 실제 공유 시트는 자동화 환경에서 확인 불가 | - |
| 다시 하기 | ✕ 두 번째 플레이부터 탭 한 번이 여러 번 처리됨 | 그림 11, 12 |

| 1. 인트로 | 2. 눈송이 받기 | 3. 선물 쌓기 | 4. 별 타이밍 |
|---|---|---|---|
| <img src="Review_fig/01_intro.png" width="170"> | <img src="Review_fig/02_game1_snow.png" width="170"> | <img src="Review_fig/03_game2_gift.png" width="170"> | <img src="Review_fig/04_game3_star.png" width="170"> |
| **5. 오너먼트 기억** | **6. 촛불 켜기** | **7. 캐럴 리듬** | **8. 전환 화면** |
| <img src="Review_fig/05_game4_ornament.png" width="170"> | <img src="Review_fig/06_game5_candle.png" width="170"> | <img src="Review_fig/07_game6_rhythm.png" width="170"> | <img src="Review_fig/08_transition.png" width="170"> |
| **9. 결과 화면** | **10. 저장된 PNG** | **11. [버그] 2회차 선물 쌓기** | **12. [버그] 2회차 별 타이밍** |
| <img src="Review_fig/09_result.png" width="170"> | <img src="Review_fig/10_saved_tree.png" width="170"> | <img src="Review_fig/11_bug_replay_game2.png" width="170"> | <img src="Review_fig/12_bug_replay_game3.png" width="170"> |

> 그림 9의 눈송이 받기 0점은 자동 플레이 스크립트가 연탄을 피하지 않고 눈송이만 쫓아가서 연탄을 37개 받은 결과다(37 × -12점).

**발견한 문제**
1. **'다시 하기' 후 탭 중복 처리** — 게임 2·3·6은 공용 영역 `#game-dom`에 click 리스너를 붙이고(`script.js:420`, `484`, `744`), `cleanup()`에서 `this._handler = null`만 하고 `removeEventListener`를 하지 않는다(`script.js:458`, `524`, `826`).
   - `#game-dom`의 click 리스너 수 측정: 게임2 1개 → 게임3 2개 → 게임6 3개 → 2회차 게임2 4개 → 2회차 게임3 5개
   - 2회차 선물 쌓기: 빨간 구역에서 한 번 탭 → `round` 0 → 2, `hits` 1인데 화면은 `❌ 2 / 8` (그림 11). 탭 한 번에 라운드 2개를 쓰므로 2회차 최대 점수는 50점이 된다.
   - 2회차 별 타이밍: 한 번 탭 → `적중: 0 / 2` (그림 12)
2. **눈송이 받기: 피한 연탄이 '놓친 눈송이'로 집계됨** — 화면 아래로 빠진 낙하물을 종류 구분 없이 `missed++` 한다(`script.js:266-267`). 측정값: `missed` 83개 중 69개가 연탄. 연탄을 잘 피할수록 적중률이 내려간다(코드 계산 77%, 연탄 제외 시 95%).
3. (경미) PRD는 전환 화면을 "2초 후 자동 진행"이라고 했지만 코드는 3초 카운트다운이다(`script.js:152`).

[x]  **2. 보안 검토를 수행했나요?**
- API 키, 비밀번호 등 민감 정보가 코드에 하드코딩되지 않았는지
- 사용자 입력값 검증 등 기본 보안 사항 확인
- 외부 데이터/의존성 사용 시 출처와 위험 검토했는지

**판정: ○ 충족** — 심각한 보안 문제는 없다. 오류 처리 누락 2건만 경미하게 있다.

| 점검 항목 | 결과 |
|---|---|
| 민감 정보 하드코딩 | 없음. `api key / secret / token / password` 검색 결과 0건. 코드에 있는 값은 공개 배포 주소 `GITHUB_URL`(`script.js:5`)뿐 |
| 사용자 입력 / XSS | 텍스트 입력란이 없다. `innerHTML` 사용처 7곳(`script.js:410, 473, 546, 651, 735, 1082, 1096`)은 모두 코드 안의 상수 문자열과 점수 숫자만 넣으므로 외부 문자열이 들어갈 경로가 없다 |
| 외부 데이터 / 의존성 | 없음. CDN·라이브러리·외부 API 호출(`fetch`, `XMLHttpRequest`)이 없고 저장소(`localStorage`)도 쓰지 않는다 |
| (경미) 공유 오류 처리 | `navigator.share()`의 Promise 거부를 처리하지 않는다(`script.js:1181`). 사용자가 공유를 취소하면 콘솔에 Uncaught 오류가 남는다. 자동화 실행에서 `NotAllowedError`가 처리되지 않은 것을 확인했다 |
| (경미) 클립보드 대체 경로 | `navigator.clipboard`는 보안 컨텍스트(https, localhost 등)에서만 있다. localhost가 아닌 일반 http 주소로 열면 `undefined`라서 `.writeText`에서 TypeError가 나고 `.catch`까지 가지 못한다(`script.js:1183`). GitHub Pages(https) 배포에서는 해당 없음 |

[x]  **3. 에러가 난 부분을 디버깅하여 "문제를 해결한 기록"을 남겼나요?**
- 에이전트가 만든 코드의 오류를 어떻게 발견하고 수정했는지
- 새로운 시도 및 추가 실험이 기록되어 있는지

**판정: △ 부분 충족** — 수정 커밋은 있지만, 오류를 어떻게 발견했고 원인이 무엇이며 어떻게 확인했는지는 기록이 없다.

- 커밋 6개 중 수정 커밋은 2개다.
  - `99608ec fix: game4 auto-advance when all rounds complete` — 오너먼트 기억 5라운드를 다 맞혀도 다음 게임으로 넘어가지 않던 문제를 `forceEndCurrentGame()` 호출로 고쳤다.
  - `4cd0090 fix: clarify tree image save button text and hint` — 저장 버튼 문구와 안내 문구를 바꿨다.
- 두 커밋 모두 제목만 있고 본문이 없다. 증상을 어떻게 발견했는지, 원인, 재현 방법, 수정 후 확인 방법이 남아 있지 않다. 테스트 코드나 디버깅 로그 문서도 없다.
- 실험 흔적이 정리되지 않았다. `_forceEndFn` 주석에 "called by skip buttons"(`script.js:16`)라고 되어 있지만 HTML에는 skip 버튼이 없다. PRD 8장의 "`GITHUB_URL` 실제 주소로 업데이트" 항목은 `001fec0`에서 반영했는데 체크되지 않았다.
- `99608ec`에서 게임 종료 처리를 고쳤지만, 같은 종류의 문제(게임이 끝난 뒤 정리 누락)가 게임 2·3·6의 리스너에 남아 있다(1번 항목의 문제 1). 증상 하나만 고치고 비슷한 곳은 점검하지 않은 것으로 보인다.



# 참고 링크 및 코드 개선

## 1.리뷰 시 참고한 링크가 있다면 링크와 간략한 설명을 첨부합니다.

| 링크 | 설명 |
|---|---|
| [MDN - EventTarget.removeEventListener()](https://developer.mozilla.org/ko/docs/Web/API/EventTarget/removeEventListener) | 리스너를 제거하려면 등록할 때와 같은 함수 참조를 넘겨야 한다. 개선 제안 1의 근거 |
| [MDN - EventTarget.addEventListener()](https://developer.mozilla.org/ko/docs/Web/API/EventTarget/addEventListener) | `signal` 옵션을 쓰면 `AbortController.abort()` 한 번으로 리스너가 함께 제거된다 |
| [MDN - AbortController](https://developer.mozilla.org/ko/docs/Web/API/AbortController) | 게임마다 컨트롤러 하나를 두고 종료 시 `abort()`로 정리하는 방식의 참고 자료 |
| [MDN - AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext) | "AudioContext는 하나 만들어 재사용하라"는 권장 사항. 개선 제안 4의 근거 |
| [MDN - Navigator.share()](https://developer.mozilla.org/ko/docs/Web/API/Navigator/share) | 사용자가 취소하면 `AbortError`, 사용자 동작 없이 호출하면 `NotAllowedError`로 Promise가 거부된다. 개선 제안 5의 근거 |
| [MDN - Clipboard API](https://developer.mozilla.org/ko/docs/Web/API/Clipboard_API) | 보안 컨텍스트(https)에서만 `navigator.clipboard`를 쓸 수 있다 |
| [MDN - Window.devicePixelRatio](https://developer.mozilla.org/ko/docs/Web/API/Window/devicePixelRatio) | 고해상도 화면에서 캔버스를 선명하게 그리는 방법. 개선 제안 6의 근거 |
| [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/) | 이번 리뷰에서 headless Chrome 자동 플레이, 화면 캡처, 리스너 개수 측정(`getEventListeners`)에 사용 |
| [How to Write a Git Commit Message](https://cbea.ms/git-commit/) | 커밋 본문에 "무엇을, 왜" 고쳤는지 쓰는 방법. 개선 제안 8의 근거 |

## 2.리뷰를 통해 개선을 제안할 부분이 있다면 내용과 간략한 설명을 첨부합니다.

우선순위: 🔴 높음(동작 오류) / 🟡 중간(잠재 오류·자원) / 🟢 낮음(품질)

**1. 🔴 게임이 끝나면 click 리스너 제거** (`script.js:420, 484, 744`)
`cleanup()`에서 `this._handler = null`만 하면 `#game-dom`에 붙은 리스너는 그대로 남는다. 그래서 '다시 하기'를 하면 탭이 중복 처리된다. 게임마다 `AbortController`를 하나 두고 종료할 때 `abort()`하면 리스너를 한 번에 정리할 수 있다.
```js
init() {
  this._ac = new AbortController();
  $id('game-dom').addEventListener('click', makeTapHandler(() => this._onTap()), { signal: this._ac.signal });
},
cleanup() { this._ac?.abort(); },
```

**2. 🔴 눈송이 받기: 눈송이를 놓쳤을 때만 `missed` 증가** (`script.js:266-267`)
지금은 피한 연탄도 놓친 것으로 세서, 연탄을 잘 피할수록 점수가 내려간다.
```js
if (f.type === 'snow' && f.y > canvas.height - 60) this.missed++;
```
연탄 1개에 -12점이고 낙하물의 25%가 연탄이라 점수가 0점으로 떨어지기 쉽다. 감점 폭도 함께 조정하면 좋겠다.

**3. 🟡 게임 종료가 두 번 처리되지 않도록 막기** (`script.js:96, 128, 455`)
선물 쌓기는 8라운드가 끝나면 `setTimeout(forceEndCurrentGame, 1200)`을 건다. 이 1.2초 사이에 제한 시간도 끝나면 `onGameEnd()`가 두 번 불린다. `onGameEnd()`가 `_forceEndFn`을 비우지 않기 때문이다. 이때 전환 화면 타이머가 2개 생겨 `currentGameIdx`가 2 증가하고, 다음 게임(별 타이밍)을 건너뛸 수 있다. 코드 분석으로 찾은 것이고 재현은 하지 않았다. `onGameEnd()` 첫 줄에서 `_forceEndFn = null`로 비우고, 이미 종료됐으면 바로 돌아가게 하면 된다.

**4. 🟡 AudioContext 재사용과 결과 음악 정지** (`script.js:1196`)
`playChristmasMusic()`은 결과 화면을 열 때마다 `new AudioContext()`를 만들고 닫지 않는다. 그래서 여러 번 플레이하면 컨텍스트가 쌓이고, '다시 하기'를 눌러도 결과 음악이 계속 나온다. 이미 있는 `getAudioCtx()`를 재사용하고, 재생한 오실레이터를 기억해 두었다가 `resetGame()`에서 멈추게 하자.

**5. 🟡 공유 오류 처리** (`script.js:1180-1186`)
`navigator.share(...)`에 `.catch()`를 붙여, 사용자가 취소했을 때(`AbortError`)는 조용히 넘기고 나머지 오류는 클립보드 복사로 넘어가게 하자. 클립보드 경로도 `navigator.clipboard`가 있는지 먼저 확인해야 TypeError가 나지 않는다.

**6. 🟢 저장 이미지 고해상도화** (`script.js:1134-1176`)
저장되는 PNG는 356×492px라서 휴대폰 화면에서 보면 흐리다. 오프스크린 캔버스를 `devicePixelRatio`(또는 고정 2~3배)만큼 키우고 `ctx.scale()` 후 트리를 다시 그리면 SNS에 올려도 선명하다.

**7. 🟢 별 타이밍 점수 기준** (`script.js:525`)
점수가 `적중 수 / 탭 수`라서 정확하게 한 번만 탭하고 기다리면 100점이다. 최소 탭 수(예: 10회)를 정하거나, 적중 수에 가중치를 주면 PRD의 "가속하는 진자 운동에 집중" 의도와 더 잘 맞는다.

**8. 🟢 디버깅 기록과 검증 방법 남기기**
- 수정 커밋에 본문을 써서 증상, 원인, 확인 방법을 남기자. 예: `fix: game4 auto-advance` 본문에 "5라운드 성공 후 phase만 done으로 바뀌고 종료 호출이 없었음 → forceEndCurrentGame 추가, 5라운드 완주 후 전환 화면 진입 확인"
- 사용하지 않는 skip 버튼 주석(`script.js:16`)을 정리하고, PRD 8장 체크리스트를 최신 상태로 맞추자.
- 이번 리뷰처럼 자동 플레이 스크립트로 "6게임 완주 → 다시 하기 → 2회차 완주"를 확인하면 1·2번 같은 회귀 버그를 미리 잡을 수 있다.

# 총평

바닐라 JS만으로 미니게임 6종, 점수에 따라 달라지는 트리 렌더링, Web Audio 효과음과 징글벨까지 외부 의존성 없이 구현한 완성도 높은 결과물이다. 모든 게임이 `init / update / getScore / cleanup`이라는 같은 형태로 `GAME_DEFS`에 등록되어 구조를 따라가기 쉽다. PRD와 README에 게임별 의도와 점수 → 트리 대응표가 잘 정리되어 있어 리뷰할 때 기준으로 삼기 좋았다. 첫 플레이는 인트로부터 PNG 저장까지 막힘없이 동작했고, 화면 디자인도 크리스마스 분위기가 잘 살아 있다.

아쉬운 점은 **게임이 끝난 뒤의 정리**다. 리스너를 제거하지 않아 '다시 하기'부터 탭이 중복 처리되고, 눈송이 받기는 연탄을 피할수록 점수가 내려가는 계산 오류가 있다. 둘 다 첫 플레이만 해서는 잘 드러나지 않는 문제라, 실행 결과를 눈으로만 확인하는 방식의 한계를 보여 준다. 또 수정 커밋에 원인과 확인 과정이 남아 있지 않아, 에이전트가 만든 코드의 오류를 어떻게 찾아 고쳤는지 따라가기 어렵다.

개선 제안 1·2번은 몇 줄만 고치면 되므로 먼저 반영하기를 권한다. 이후 "2회차 플레이까지 확인"하는 검증 절차와 커밋 본문 기록을 습관으로 만들면, 이미 좋은 기획과 구현이 더 단단한 결과물이 될 것이다.
