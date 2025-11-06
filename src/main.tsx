import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import App from './pages/App'
import './index.css'
import History from './pages/History'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/history" element={<History />} />
        <Route path="*" element={<div style={{padding:16}}><p>No encontrado</p><Link to="/">Ir al inicio</Link></div>} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
)
