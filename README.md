# SignBridge

[Open the deployed app](https://app.signbridge.id.vn/home) · [Tiếng Việt](README.vi.md)

SignBridge helps Deaf and hearing people learn and practise Vietnamese Sign Language (VSL). A learner can look up a sign, study vocabulary by topic and try a supported sign in front of a phone camera. The project draws on signing data from **CLB Khiếm thính SOL**, a Deaf community club that contributed language and community expertise.

**SVOU Startup 2026 semifinalist.** As of 17 November 2026, the team had presented in the semifinal and was awaiting the decision on advancement to the final.

## From a sign to a result

| Capture a sign | Review the result |
| --- | --- |
| ![Camera practice screen with upper-body framing guidance](ai-pipeline/evidence/screens/C1_camera_running.jpg) | ![Recognition result showing the Vietnamese phrase Thể dục and feedback buttons](ai-pipeline/evidence/screens/C1_result.jpg) |
| The camera view guides the learner into frame. The frontend starts on-device recognition once video frames are available. | This example returns *Thể dục* (“exercise”). The learner can switch between standard and simplified Vietnamese, confirm or reject the result, or try another sign. |

These images show a recorded prototype session with an isolated sign. The confidence shown belongs to that example. Recognition covers a controlled vocabulary. Camera angle, hand visibility and signing outside that vocabulary can affect results.

## Learning and practice

- **Dictionary and flashcards.** Look up a sign, then practise vocabulary and sentences by topic. [Topic study screen](android-app/src/features/flashcards/pages/TopicStudyPage.tsx)
- **Vietnamese text to signs.** Enter a phrase to view the available sign sequence and its visual playback. [Text-to-sign implementation](android-app/src/features/text-to-sign)
- **Camera practice.** MediaPipe extracts landmarks on the device. The recognition pipeline uses these features to suggest a supported sign. [Camera screen](android-app/src/features/recognition/pages/SignToTextCameraPage.tsx) · [Model pipeline and evaluation](ai-pipeline/README.md)

## Team and contributions

| Team member | Contribution |
| --- | --- |
| **Trịnh Thị Anh Thư** | Team lead, frontend and product. Built the learner-facing React/TypeScript flows, integrated APIs and worked on Android/PWA delivery. Led business planning and coordinated the competition submission. |
| Lê Hoàng Bảo Trân | Sign animation, avatar retargeting and technical coordination with SOL on sign and motion review. |
| Nguyễn Triệu Duy | FastAPI backend, data architecture, storage and deployment infrastructure. |
| Bùi Trọng Nghĩa | Recognition data, landmark processing, model evaluation and sign-to-text integration. |

One frontend issue surfaced at camera startup: the video preview could appear before frames were ready for inference. Anh Thư updated camera mirroring and the recognition startup sequence. [Implementation commit](https://github.com/thuttat/signbridge/commit/25d04569fad37c9a097dc9763960f0c23f9a9245)

## Repository and local development

The [React/TypeScript client](android-app) uses Vite and Capacitor. The [FastAPI backend](backend) manages application data and media references. Model training and evaluation live in [ai-pipeline](ai-pipeline), and the [project website](website) is separate from the learner app.

To start the frontend, use Node.js 24 as in [frontend CI](.github/workflows/frontend-ci.yml). Set `VITE_API_BASE_URL` in `android-app/.env.local` to your API base including `/api/v1` (for example, `http://localhost:8000/api/v1` for a local backend). From the repository root:

```sh
cd android-app
npm ci
npm run dev
```

The asset step downloads the MediaPipe model on first use. API-backed features require a running backend and access to the configured media. From `android-app/`, use `npm test`, `npm run lint` and `npm run build` for the frontend checks.
