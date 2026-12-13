import { createContext, useContext, useState } from 'react';
import { api, setTokens, getTokens } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [authed, setAuthed] = useState(Boolean(getTokens()));

  const submit = (path) => async (body) => {
    const { data } = await api.post(`/auth/${path}`, body);
    setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    setAuthed(true);
  };
  const logout = () => {
    setTokens(null);
    setAuthed(false);
  };
  return <Ctx.Provider value={{ authed, login: submit('login'), register: submit('register'), logout }}>{children}</Ctx.Provider>;
}
