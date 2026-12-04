import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'

import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'

// 처음 화면에 필요 없는 페이지는 들어갈 때 불러온다.
const StudyPage = lazy(() => import('./pages/StudyPage'))
const StudyCharacterPage = lazy(() => import('./pages/StudyCharacterPage'))
const CreateCharacterPage = lazy(() => import('./pages/CreateCharacterPage'))
const CharacterPage = lazy(() => import('./pages/CharacterPage'))
const StatsPage = lazy(() => import('./pages/StatsPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const FriendsPage = lazy(() => import('./pages/FriendsPage'))
const AddFriendPage = lazy(() => import('./pages/AddFriendPage'))
const RoomsPage = lazy(() => import('./pages/RoomsPage'))
const RoomPage = lazy(() => import('./pages/RoomPage'))
const JoinRoomPage = lazy(() => import('./pages/JoinRoomPage'))
const LegalPage = lazy(() => import('./pages/LegalPage'))

export default function App() {
  return (
    <Suspense fallback={<div className="page-loading" aria-hidden="true" />}>
      <Routes>
        <Route path="/study" element={<StudyPage />} />
        <Route path="/study/:characterId" element={<StudyCharacterPage />} />
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="/characters/new" element={<CreateCharacterPage />} />
          <Route path="/characters/:characterId" element={<CharacterPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/friends/add/:code" element={<AddFriendPage />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/rooms/join/:token" element={<JoinRoomPage />} />
          <Route path="/rooms/:roomId" element={<RoomPage />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
