import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MapPin } from "lucide-react";
import { motion } from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import {
  DeskPlant,
  PaperClipObj,
  TakeawayCoffeeCup,
  WoodenPencil,
} from "@/components/brand/FreelancerObjects";
import { CheckerStrip } from "@/components/brand/GeometricGraphics";
import { EASE_OUT, VIEWPORT_ONCE } from "@/components/brand/MotionPrimitives";

function getISTTime(): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${formatter.format(new Date())} IST`;
  } catch {
    return "IST";
  }
}

const FOOTER_COLUMNS = [
  {
    heading: "EXPLORE",
    links: [
      { label: "Home", to: "/" },
      { label: "How It Works", to: "/#how-it-works" },
      { label: "Features", to: "/#features" },
      { label: "Sample Projects", to: "/#sample-projects" },
      { label: "Pricing", to: "/#pricing" },
    ],
  },
  {
    heading: "COMPANY",
    links: [
      { label: "About Us", to: "/about" },
      { label: "Our Mission", to: "/mission" },
    ],
  },
  {
    heading: "TRUST & SECURITY",
    links: [
      { label: "Security Overview", to: "/security" },
      { label: "Privacy & Data Protection", to: "/privacy-data-protection" },
      { label: "Data Handling Policy", to: "/data-handling" },
      { label: "AI Transparency", to: "/ai-transparency" },
      { label: "Data Retention & Deletion", to: "/data-retention" },
      { label: "System Status", to: "/status" },
    ],
  },
  {
    heading: "LEGAL",
    links: [
      { label: "Privacy Policy", to: "/privacy" },
      { label: "Terms of Service", to: "/terms" },
      { label: "Cookie Policy", to: "/cookies" },
      { label: "Acceptable Use Policy", to: "/acceptable-use" },
      { label: "Refund & Cancellation Policy", to: "/refund-policy" },
      { label: "AI Usage Disclaimer", to: "/ai-disclaimer" },
    ],
  },
];

export const Footer: React.FC = () => {
  const [istTime, setIstTime] = useState(getISTTime);
  const { pathname } = useLocation();

  useEffect(() => {
    const id = window.setInterval(() => setIstTime(getISTTime()), 60000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <footer className="print:hidden relative overflow-hidden bg-jaali-dark text-cream">
      <CheckerStrip className="h-3.5 w-full" />

      <div className="mx-auto max-w-[1440px] px-4 pt-14 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-10 border-b border-cream/15 pb-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Link to="/" aria-label="Back to home">
              <Logo variant="light" />
            </Link>
            <p className="mt-4 max-w-[290px] font-body text-sm font-medium text-cream/75">
              Extract what&rsquo;s stated. Expose what&rsquo;s uncertain. Never
              invent what&rsquo;s missing.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <DeskPlant className="h-12 w-10" />
              <TakeawayCoffeeCup className="h-12 w-9" />
              <WoodenPencil className="h-5 w-16 -rotate-6" />
              <PaperClipObj className="h-8 w-5 invert opacity-80" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
            {FOOTER_COLUMNS.map((col, idx) => (
              <motion.div
                key={col.heading}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT }}
              >
                <h3 className="font-body text-xs font-bold uppercase tracking-wider text-haldi">
                  {col.heading}
                </h3>
                <ul className="mt-4 space-y-2.5 font-ui text-[13px] text-cream/85">
                  {col.links.map((link) => {
                    const isActive = pathname === link.to;
                    return (
                      <li key={link.to}>
                        <Link
                          to={link.to}
                          aria-current={isActive ? "page" : undefined}
                          className={`hover:text-haldi hover:underline ${
                            isActive ? "text-haldi underline font-semibold" : ""
                          }`}
                        >
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-6 font-ui text-xs text-cream/75">
          <p>© 2026 BriefReady. Built in India.</p>
          <div className="inline-flex items-center gap-2 rounded-full border border-cream/25 bg-ink-2 px-3 py-1 font-mono text-xs text-cream">
            <MapPin size={13} className="text-haldi" aria-hidden="true" />
            <span>INDIA · {istTime}</span>
          </div>
        </div>

        <div className="relative mt-4 flex items-end justify-center overflow-hidden pt-4">
          <motion.p
            aria-label="BriefReady"
            initial={{ y: 40, opacity: 0 }}
            whileInView={{ y: 0, opacity: 1 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.65, ease: EASE_OUT }}
            className="font-display select-none whitespace-nowrap text-center text-[15.5vw] sm:text-[16vw] leading-[0.82] tracking-tight uppercase text-cream translate-y-[12%]"
          >
            BRIEFREADY
          </motion.p>
        </div>
      </div>
    </footer>
  );
};
