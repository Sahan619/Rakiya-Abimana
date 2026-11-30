"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { I18nextProvider } from "react-i18next";

import i18n from "../lib/i18n";
import { LanguageProvider } from "../context/LanguageContext";
import { AuthProvider } from "../context/AuthContext";
import { Navbar } from "../components/Navbar";
import { SiteFooter } from "../components/SiteFooter";

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <I18nextProvider i18n={i18n}>
      <LanguageProvider>
        <AuthProvider>
          <Navbar />
          <main className={`mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 ${pathname === "/register" ? "py-1" : "py-8"}`}>
            {children}
          </main>
          {pathname !== "/register" && <SiteFooter />}
        </AuthProvider>
      </LanguageProvider>
    </I18nextProvider>
  );
}
