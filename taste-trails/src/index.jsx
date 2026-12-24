import React from 'react'
import { createRoot } from 'react-dom/client'
import { AuthProvider } from './context/AuthContext'
import App from './App.jsx'
import AdminApp from './admin/AdminApp.jsx'
import './index.css'

const adminPath = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {adminPath ? <AdminApp /> : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </React.StrictMode>
)
