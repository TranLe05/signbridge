import { Navigate, Route, Routes } from 'react-router-dom'

import { LoginPage } from './features/auth/pages/LoginPage'
import { RegisterPage } from './features/auth/pages/RegisterPage'
import { DictionaryPage } from './features/dictionary/pages/DictionaryPage'
import { SignDetailPage } from './features/dictionary/pages/SignDetailPage'
import { HomePage } from './features/home/pages/HomePage'
import { RecognitionResultPage } from './features/recognition/pages/RecognitionResultPage'
import { SignToTextCameraPage } from './features/recognition/pages/SignToTextCameraPage'
import { SettingsPage } from './features/settings/pages/SettingsPage'
import { AvatarPlayerPage } from './features/text-to-sign/pages/AvatarPlayerPage'
import { TextToSignInputPage } from './features/text-to-sign/pages/TextToSignInputPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/register"
        element={<RegisterPage />}
      />

      <Route path="/home" element={<HomePage />} />

      <Route
        path="/camera"
        element={<SignToTextCameraPage />}
      />

      <Route
        path="/recognition-result"
        element={<RecognitionResultPage />}
      />

      <Route
        path="/text-to-sign"
        element={<TextToSignInputPage />}
      />

      <Route
        path="/avatar-player"
        element={<AvatarPlayerPage />}
      />

      <Route
        path="/dictionary"
        element={<DictionaryPage />}
      />

      <Route
        path="/sign-detail/:slug"
        element={<SignDetailPage />}
      />

      <Route
        path="/settings"
        element={<SettingsPage />}
      />

      <Route
        path="*"
        element={<Navigate to="/login" replace />}
      />
    </Routes>
  )
}