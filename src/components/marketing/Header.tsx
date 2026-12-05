import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import {
  PaperClipObj,
  WoodenPencil,
} from "@/components/brand/FreelancerObjects";
import { EASE_OUT } from "@/components/brand/MotionPrimitives";

const NAV_LINKS = [
  { label: "HOW IT WORKS", to: "/#how-it-works" },
  { label: "ABOUT", to: "/about" },
  { label: "AI TRANSPARENCY", to: "/ai-transparency" },
  { label: "SECURITY", to: "/security" },
  { label: "STATUS", to: "/status" },
];

export const Header: React.FC = () => {
  const [showNavLinks, setShowNavLinks] = useState(true);
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const currentY = window.scrollY;
      setIsScrolled(currentY > 24);
      if (currentY < 80) {
        setShowNavLinks(true);
      } else if (currentY > lastY + 8) {
        setShowNavLinks(false);
      } else if (currentY < lastY - 8) {
        setShowNavLinks(true);
      }
      lastY = currentY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <>
      <header
        className={`print:hidden sticky top-0 z-40 w-full transition-all duration-200 ${
          isScrolled
            ? "h-[64px] bg-cream border-b-[1.5px] border-ink/15"
            : "h-[72px] bg-cream"
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-10">
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            <Link
              to="/"
              aria-label="BriefReady home"
              className="group flex items-center gap-2 shrink-0 rounded-md focus-visible:outline-jamun"
            >
              <Logo />
              <WoodenPencil className="hidden h-4 w-12 -rotate-12 transition-transform duration-200 group-hover:rotate-0 lg:block" />
            </Link>
          </motion.div>

          <div className="flex items-center gap-4 lg:gap-7">
            <nav
              aria-label="Primary navigation"
              className={`hidden md:flex items-center gap-5 lg:gap-7 transition-all duration-200 ${
                showNavLinks
                  ? "opacity-100 translate-y-0 pointer-events-auto"
                  : "opacity-0 -translate-y-2 pointer-events-none"
              }`}
            >
              {NAV_LINKS.map((link, idx) => {
                const isActive = pathname === link.to;
                return (
                  <motion.div
                    key={link.to}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.35,
                      delay: 0.08 + idx * 0.05,
                      ease: EASE_OUT,
                    }}
                  >
                    <Link
                      to={link.to}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative font-body text-[13px] font-semibold uppercase tracking-[0.03em] transition-colors hover:text-kesari after:absolute after:-bottom-1 after:left-0 after:h-[2px] after:bg-kesari after:transition-all after:duration-200 hover:after:w-full ${
                        isActive ? "text-kesari after:w-full" : "text-ink after:w-0"
                      }`}
                    >
                      {link.label}
                    </Link>
                  </motion.div>
                );
              })}
            </nav>

            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: 0.25, ease: EASE_OUT }}
              className="relative flex items-center"
            >
              <PaperClipObj className="pointer-events-none absolute -top-2 -left-3 hidden h-6 w-4 -rotate-12 sm:block" />
              <Link
                to="/app/dashboard"
                className="group br-btn br-btn-haldi h-10 px-4 sm:px-5"
              >
                <span>START A BRIEF</span>
                <ArrowRight
                  size={16}
                  strokeWidth={2.2}
                  className="transition-transform duration-150 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            </motion.div>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream-2 text-ink md:hidden"
            >
              <Menu size={20} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-cream p-6 md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            <div className="flex items-center justify-between">
              <Link to="/" onClick={() => setMobileOpen(false)}>
                <Logo />
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-haldi text-ink shadow-sticker"
              >
                <X size={22} strokeWidth={2.5} />
              </button>
            </div>

            <nav className="flex flex-col gap-3 py-6">
              {[
                { label: "HOME", to: "/" },
                { label: "ABOUT US", to: "/about" },
                { label: "OUR MISSION", to: "/mission" },
                { label: "AI TRANSPARENCY", to: "/ai-transparency" },
                { label: "SECURITY", to: "/security" },
                { label: "PRIVACY", to: "/privacy" },
                { label: "TERMS", to: "/terms" },
                { label: "SYSTEM STATUS", to: "/status" },
              ].map((link, idx) => (
                <motion.div
                  key={link.to}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22, delay: idx * 0.04 }}
                >
                  <Link
                    to={link.to}
                    onClick={() => setMobileOpen(false)}
                    className="block font-display text-[36px] leading-[1.04] uppercase text-ink transition-colors hover:text-kesari"
                  >
                    {link.label}
                  </Link>
                </motion.div>
              ))}
            </nav>

            <div className="border-t-[1.5px] border-ink pt-5">
              <Link
                to="/app/dashboard"
                onClick={() => setMobileOpen(false)}
                className="br-btn br-btn-haldi h-12 w-full text-sm"
              >
                <span>START A BRIEF</span>
                <ArrowRight size={18} strokeWidth={2.2} />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
