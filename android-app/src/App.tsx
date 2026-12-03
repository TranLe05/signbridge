import { OfflineAssetsPage } from './features/offline/OfflineAssetsPage'
import { TranslationReviewPage } from './features/admin/TranslationReviewPage'
import { AdminOrganizationsPage } from './features/admin/AdminOrganizationsPage'
import { ContributionConsentPage } from './features/contribution/pages/ContributionConsentPage'
import { StaffRoute } from './features/admin/StaffRoute'
import { AdminMotionPage } from './features/admin/AdminMotionPage'
import { PlanCheckoutPage } from './features/settings/pages/PlanCheckoutPage'
import { SubscriptionSettingsPage } from './features/settings/pages/SubscriptionSettingsPage'
import { OrganizationSettingsPage } from './features/settings/pages/OrganizationSettingsPage'
import { PaymentResultPage } from './features/settings/pages/PaymentResultPage'
import { TopicStudyPage } from './features/flashcards/pages/TopicStudyPage'
import { SentenceStudyPage } from './features/flashcards/pages/SentenceStudyPage'
import { lazy, Suspense } from 'react'
import {
  Navigate,
  Route,
  Routes,
} from 'react-router-dom'

import { PwaUpdatePrompt } from './components/pwa/PwaUpdatePrompt'

import { ForgotPasswordPage } from './features/auth/pages/ForgotPasswordPage'
import { LoginPage } from './features/auth/pages/LoginPage'
import { RegisterPage } from './features/auth/pages/RegisterPage'
import { ResetPasswordPage } from './features/auth/pages/ResetPassword'

import { ContributionHistoryPage } from './features/contribution/pages/ContributionHistoryPage'
import { ContributionHubPage } from './features/contribution/pages/ContributionHubPage'
import { RecordContributionPage } from './features/contribution/pages/RecordContributionPage'
import { ReviewContributionPage } from './features/contribution/pages/ReviewContributionPage'
import { SubmitContributionPage } from './features/contribution/pages/SubmitContributionPage'

import { DictionaryPage } from './features/dictionary/pages/DictionaryPage'
import { SignDetailPage } from './features/dictionary/pages/SignDetailPage'

import { FlashcardHomePage } from './features/flashcards/pages/FlashcardHomePage'
import { FlashcardPracticePage } from './features/flashcards/pages/FlashcardPracticePage'
import { FlashcardResultPage } from './features/flashcards/pages/FlashcardResultPage'
import { LearningProgressPage } from './features/flashcards/pages/LearningProgressPage'

import { HomePage } from './features/home/pages/HomePage'
import { ProfilePage } from './features/profile/ProfilePage'

import { RecognitionResultPage } from './features/recognition/pages/RecognitionResultPage'
import { SignToTextCameraPage } from './features/recognition/pages/SignToTextCameraPage'

import { SettingsPage } from './features/settings/pages/SettingsPage'
import { PlansPage } from './features/settings/pages/PlansPage'
import { DisplaySettingsPage } from './features/settings/pages/DisplaySettingsPage'
import { PrivacySettingsPage } from './features/settings/pages/PrivacySettingsPage'
import { AboutSettingsPage } from './features/settings/pages/AboutSettingsPage'

import { AvatarPlayerPage } from './features/text-to-sign/pages/AvatarPlayerPage'
import { TextToSignFlowLayout } from './features/text-to-sign/pages/TextToSignFlowLayout'
import { TextToSignResultPage } from './features/text-to-sign/pages/TextToSignResultPage'
import { TextToSignInputPage } from './features/text-to-sign/pages/TextToSignInputPage'

import { CompanyPortal } from './features/company/CompanyPortal'
import { ProtectedRoute } from './routes/ProtectedRoute'

import { AppProvider } from './features/classroom/classroom.context'
import { OrganizationRoleRoute } from './routes/OrganizationRoleRoute'
import { TeacherLayout } from './features/teacher/TeacherLayout'
import { TeacherClasses } from './features/teacher/classes/TeacherClasses'
import {
  ClassWorkspace,
  DefaultClassTab,
  LearnersTab,
} from './features/teacher/classes/ClassWorkspace'
import {
  TeacherAssignmentResult,
  TeacherAssignments,
} from './features/teacher/assignments/TeacherAssignments'
import { AssignWizard } from './features/teacher/assignments/AssignWizard'
import { LearnerB2BLayout } from './features/student-b2b/LearnerB2BLayout'
import {
  LearnerAssignmentPage,
  LearnerClassPage,
  LearnerHome,
  LearnerResultPage,
  LearnerResults,
} from './features/student-b2b/LearnerPages'
import { LearnerPlayer } from './features/student-b2b/Player'

const MotionSamplePage = lazy(async () => {
  const module = await import(
    './features/motion/pages/MotionSamplePage'
  )

  return { default: module.MotionSamplePage }
})

export default function App() {
  return (
    <AppProvider>
      <Routes>
        {/* Public authentication routes */}
        <Route
          path="/"
          element={<Navigate to="/login" replace />}
        />

        <Route
          path="/login"
          element={<LoginPage />}
        />

        <Route
          path="/register"
          element={<RegisterPage />}
        />

        <Route
          path="/forgot-password"
          element={<ForgotPasswordPage />}
        />

        <Route
          path="/reset-password"
          element={<ResetPasswordPage />}
        />

        <Route path="/offline" element={<OfflineAssetsPage />} />
        <Route path="/offline/camera" element={<SignToTextCameraPage offlineMode />} />
        {/* Public dictionary */}
        <Route
          path="/dictionary"
          element={<DictionaryPage />}
        />

        <Route
          path="/sign-detail/:slug"
          element={<SignDetailPage />}
        />

        {/* Routes requiring an authenticated session */}
        <Route element={<ProtectedRoute />}>
          <Route
            path="/home"
            element={<HomePage />}
          />

          <Route
            path="/profile"
            element={<ProfilePage />}
          />

          <Route
            path="/settings"
            element={<SettingsPage />}
          />

          <Route
            path="/settings/display"
            element={<DisplaySettingsPage />}
          />

          <Route
            path="/settings/privacy"
            element={<PrivacySettingsPage />}
          />

          <Route
            path="/settings/about"
            element={<AboutSettingsPage />}
          />

          <Route path="/contribute/:id/consents" element={<ContributionConsentPage />} />
          <Route path="/review/translations" element={<StaffRoute qa><TranslationReviewPage /></StaffRoute>} />
          <Route path="/admin/organizations" element={<StaffRoute><AdminOrganizationsPage /></StaffRoute>} />
          <Route path="/admin/motions" element={<StaffRoute><AdminMotionPage /></StaffRoute>} />
          <Route path="/plans/checkout" element={<PlanCheckoutPage />} />
          <Route path="/settings/subscription" element={<SubscriptionSettingsPage />} />
          <Route path="/company" element={<CompanyPortal />} />
          <Route path="/company/members" element={<CompanyPortal members />} />
          <Route path="/settings/organization" element={<OrganizationSettingsPage />} />

          <Route path="/payment-result" element={<PaymentResultPage />} />

          <Route
            path="/plans"
            element={<PlansPage />}
          />

          <Route
            path="/learning/progress"
            element={<LearningProgressPage />}
          />

          <Route
            path="/flashcards"
            element={<FlashcardHomePage />}
          />

          <Route path="/flashcards/study" element={<TopicStudyPage />} />
          <Route path="/flashcards/sentences" element={<SentenceStudyPage />} />

          <Route
            path="/flashcards/practice"
            element={<FlashcardPracticePage />}
          />

          <Route
            path="/flashcards/result"
            element={<FlashcardResultPage />}
          />

          <Route
            path="/contribute"
            element={<ContributionHubPage />}
          />

          <Route
            path="/contribute/record"
            element={<RecordContributionPage />}
          />

          <Route
            path="/contribute/submit"
            element={<SubmitContributionPage />}
          />

          <Route
            path="/contribute/review"
            element={<ReviewContributionPage />}
          />

          <Route
            path="/contribute/history"
            element={<ContributionHistoryPage />}
          />

          <Route
            path="/camera"
            element={<SignToTextCameraPage />}
          />

          <Route
            path="/recognition-result"
            element={<RecognitionResultPage />}
          />

          <Route path="/text-to-sign" element={<TextToSignFlowLayout />}>
            <Route index element={<TextToSignInputPage />} />
            <Route path="result" element={<TextToSignResultPage />} />
          </Route>

          <Route
            path="/avatar-player"
            element={<AvatarPlayerPage />}
          />

          <Route
            path="/motion-sample"
            element={
              <Suspense
                fallback={
                  <p role="status">
                    Đang tải trình phát chuyển động…
                  </p>
                }
              >
                <MotionSamplePage />
              </Suspense>
            }
          />

          {/* Cổng Giáo viên (Desktop) */}
          <Route element={<OrganizationRoleRoute allow={['teacher', 'owner']} title="Cổng giáo viên" />}>
            <Route element={<TeacherLayout />}>
              <Route path="/teacher" element={<Navigate to="/teacher/classes" replace />} />
              <Route path="/teacher/classes" element={<TeacherClasses />} />
              <Route path="/teacher/classes/:classId/assign" element={<AssignWizard />} />
              <Route path="/teacher/classes/:classId" element={<ClassWorkspace />}>
                <Route index element={<DefaultClassTab />} />
                <Route path="learners" element={<LearnersTab />} />
                <Route path="assignments" element={<TeacherAssignments />} />
                <Route path="assignments/:assignmentId" element={<TeacherAssignmentResult />} />
              </Route>
            </Route>
          </Route>

          {/* Không gian Học viên B2B (Mobile tách riêng B2C) */}
          <Route element={<OrganizationRoleRoute allow={['learner', 'teacher', 'owner']} title="Lớp của tôi" />}>
            <Route
                path="/learner/assignments/:assignmentId/play"
                element={
                  <LearnerB2BLayout fullScreen>
                    <LearnerPlayer />
                  </LearnerB2BLayout>
                }
            />
            <Route path="/learner" element={<LearnerB2BLayout />}>
              <Route index element={<LearnerHome />} />
              <Route path="classes/:classId" element={<LearnerClassPage />} />
              <Route path="classes/:classId/assignments/:assignmentId" element={<LearnerAssignmentPage />} />
              <Route path="assignments/:assignmentId/result" element={<LearnerResultPage />} />
              <Route path="results" element={<LearnerResults />} />
              <Route path="dictionary" element={<DictionaryPage />} />
              <Route path="camera" element={<SignToTextCameraPage />} />
              <Route path="flashcards" element={<FlashcardHomePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
            <Route path="/student" element={<Navigate to="/learner" replace />} />
            <Route path="/student-b2b" element={<Navigate to="/learner" replace />} />
          </Route>
        </Route>

        <Route
          path="*"
          element={<Navigate to="/login" replace />}
        />
      </Routes>

      <PwaUpdatePrompt />
    </AppProvider>
  )
}
