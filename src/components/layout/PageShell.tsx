import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { ScrollProgressBar } from "@/components/brand/MotionPrimitives";

export const PageShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname, hash]);

  return (
    <div data-intensity="loud" className="relative z-[1] min-h-screen text-ink">
      <ScrollProgressBar />
      <Header />
      <main>{children}</main>
      <Footer />
    </div>
  );
};
