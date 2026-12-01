import { Route, Routes } from 'react-router-dom'

import Layout from './components/Layout'
import CharacterPage from './pages/CharacterPage'
import CreateCharacterPage from './pages/CreateCharacterPage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import StatsPage from './pages/StatsPage'
import StudyCharacterPage from './pages/StudyCharacterPage'
import StudyPage from './pages/StudyPage'

export default function App() {
  return (
    <Routes>
      <Route path="/study" element={<StudyPage />} />
      <Route path="/study/:characterId" element={<StudyCharacterPage />} />
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="/characters/new" element={<CreateCharacterPage />} />
        <Route path="/characters/:characterId" element={<CharacterPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
