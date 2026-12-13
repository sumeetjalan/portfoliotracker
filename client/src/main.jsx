import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import './styles.css';

// Retry only transient failures (network errors, 5xx). Retrying a 4xx never helps and delays the error message.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (count, err) => count < 2 && (!err.response || err.response.status >= 500), refetchOnWindowFocus: false },
  },
});

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter>
  </QueryClientProvider>
);
