import React from "react";
import { motion, useReducedMotion } from "framer-motion";

/* Realistic, dimensional physical-product SVG renders for freelancer lifestyle */

export const CeramicCoffeeMug: React.FC<{ className?: string }> = ({
  className = "w-20 h-20",
}) => {
  const shouldReduce = useReducedMotion();
  return (
    <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Ceramic coffee mug with steam">
      <motion.path
        d="M32 24C29 18 35 12 32 6"
        stroke="#231F20"
        strokeWidth="2.2"
        strokeLinecap="round"
        animate={shouldReduce ? undefined : { y: [0, -3, 0], opacity: [0.45, 0.9, 0.45] }}
        transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.path
        d="M46 21C43 15 49 9 46 3"
        stroke="#231F20"
        strokeWidth="2.2"
        strokeLinecap="round"
        animate={shouldReduce ? undefined : { y: [0, -4, 0], opacity: [0.5, 0.95, 0.5] }}
        transition={{ duration: 3.2, delay: 0.4, repeat: Infinity, ease: "easeInOut" }}
      />
      <path d="M64 42H73C79 42 82 47 82 54C82 61 79 66 73 66H64" stroke="#231F20" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M64 42H73C79 42 82 47 82 54C82 61 79 66 73 66H64" stroke="#F4F0E8" strokeWidth="3" strokeLinecap="round" />
      <path d="M18 35H66V74C66 80 58 84 42 84C26 84 18 80 18 74V35Z" fill="#FA5A00" stroke="#231F20" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="24" y="42" width="5" height="32" rx="2.5" fill="#FBF8F2" opacity="0.45" />
      <ellipse cx="42" cy="35" rx="24" ry="7" fill="#F4F0E8" stroke="#231F20" strokeWidth="2.5" />
      <ellipse cx="42" cy="35.5" rx="19" ry="4.5" fill="#3A3536" stroke="#231F20" strokeWidth="1.5" />
    </svg>
  );
};

export const StudioHeadphones: React.FC<{ className?: string }> = ({ className = "w-24 h-24" }) => (
  <svg viewBox="0 0 104 104" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Studio headphones">
    <path d="M22 56V46C22 26 35 14 52 14C69 14 82 26 82 46V56" stroke="#231F20" strokeWidth="9" strokeLinecap="round" />
    <path d="M22 56V46C22 26 35 14 52 14C69 14 82 26 82 46V56" stroke="#5B4EF0" strokeWidth="5" strokeLinecap="round" />
    <rect x="12" y="50" width="16" height="32" rx="8" fill="#231F20" />
    <rect x="15" y="53" width="10" height="26" rx="5" fill="#3A3536" />
    <rect x="24" y="54" width="6" height="24" rx="3" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
    <rect x="76" y="50" width="16" height="32" rx="8" fill="#231F20" />
    <rect x="79" y="53" width="10" height="26" rx="5" fill="#3A3536" />
    <rect x="74" y="54" width="6" height="24" rx="3" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
  </svg>
);

export const ClientSmartphone: React.FC<{
  badgeCount?: string;
  title?: string;
  preview?: string;
  className?: string;
}> = ({ badgeCount = "3", title = "Client WhatsApp", preview = "Can we add 2 more pages?", className = "w-28 h-44" }) => (
  <svg viewBox="0 0 116 184" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Smartphone with client notification">
    <rect x="8" y="10" width="96" height="166" rx="18" fill="#231F20" />
    <rect x="14" y="16" width="84" height="154" rx="13" fill="#F4F0E8" stroke="#3A3536" strokeWidth="1.5" />
    <rect x="42" y="21" width="28" height="6" rx="3" fill="#231F20" />
    <rect x="18" y="32" width="76" height="20" rx="5" fill="#22D36C" stroke="#231F20" strokeWidth="1.5" />
    <text x="24" y="45" fill="#231F20" fontFamily="Inter, sans-serif" fontSize="8.5" fontWeight="700">{title}</text>
    <rect x="18" y="58" width="76" height="44" rx="7" fill="#FFFFFF" stroke="#231F20" strokeWidth="1.5" />
    <text x="23" y="73" fill="#231F20" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="700">New Message</text>
    <text x="23" y="86" fill="#3A3536" fontFamily="JetBrains Mono, monospace" fontSize="7.2">{preview.slice(0, 18)}</text>
    <text x="23" y="96" fill="#3A3536" fontFamily="JetBrains Mono, monospace" fontSize="7.2">{preview.slice(18, 34)}</text>
    <rect x="18" y="108" width="76" height="22" rx="6" fill="#8FCDEE" stroke="#231F20" strokeWidth="1.5" />
    <path d="M26 119H30M34 114V124M39 112V126M44 116V122M49 113V125M54 117V121M59 115V123M65 119H84" stroke="#231F20" strokeWidth="2" strokeLinecap="round" />
    <circle cx="96" cy="18" r="12" fill="#FA5A00" stroke="#231F20" strokeWidth="2" />
    <text x="92" y="22" fill="#231F20" fontFamily="Anton, sans-serif" fontSize="13">{badgeCount}</text>
  </svg>
);

export const SpiralNotebook: React.FC<{ className?: string }> = ({ className = "w-24 h-28" }) => (
  <svg viewBox="0 0 100 116" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Spiral notebook">
    <rect x="20" y="14" width="70" height="92" rx="7" fill="#D8CFC7" stroke="#231F20" strokeWidth="2" />
    <rect x="16" y="10" width="70" height="92" rx="7" fill="#8FCDEE" stroke="#231F20" strokeWidth="2.4" />
    <rect x="28" y="28" width="46" height="32" rx="4" fill="#FBF8F2" stroke="#231F20" strokeWidth="1.8" />
    <path d="M34 38H68M34 46H62M34 54H54" stroke="#231F20" strokeWidth="2" strokeLinecap="round" />
    {[22, 34, 46, 58, 70, 82, 92].map((y) => (
      <path key={y} d={`M8 ${y}H22`} stroke="#231F20" strokeWidth="3.2" strokeLinecap="round" />
    ))}
  </svg>
);

export const StickyNoteStack: React.FC<{ label?: string; color?: string; className?: string }> = ({
  label = "Scope?",
  color = "#F2DF3F",
  className = "w-20 h-20",
}) => (
  <svg viewBox="0 0 88 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Sticky note stack">
    <rect x="14" y="14" width="64" height="64" rx="4" fill="#EEE5DB" stroke="#231F20" strokeWidth="2" transform="rotate(4 46 46)" />
    <path d="M10 10H74V58L58 74H10V10Z" fill={color} stroke="#231F20" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M58 74V58H74L58 74Z" fill="#D8CFC7" stroke="#231F20" strokeWidth="2" strokeLinejoin="round" />
    <text x="18" y="34" fill="#231F20" fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="700">{label}</text>
    <path d="M18 44H56M18 53H46" stroke="#231F20" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const WoodenPencil: React.FC<{ className?: string }> = ({ className = "w-24 h-8" }) => (
  <svg viewBox="0 0 120 32" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Sharpened wooden pencil">
    <rect x="4" y="8" width="12" height="16" rx="4" fill="#F37EE5" stroke="#231F20" strokeWidth="2" />
    <rect x="14" y="8" width="10" height="16" fill="#D8CFC7" stroke="#231F20" strokeWidth="2" />
    <rect x="24" y="8" width="72" height="16" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
    <path d="M24 13H96M24 19H96" stroke="#231F20" strokeWidth="1" opacity="0.35" />
    <path d="M96 8L116 16L96 24V8Z" fill="#EEE5DB" stroke="#231F20" strokeWidth="2" strokeLinejoin="round" />
    <path d="M109 13.2L116 16L109 18.8V13.2Z" fill="#231F20" />
  </svg>
);

export const PaperClipObj: React.FC<{ className?: string }> = ({ className = "w-10 h-14" }) => (
  <svg viewBox="0 0 40 60" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    <path d="M14 20V42C14 46.4 17.6 50 22 50C26.4 50 30 46.4 30 42V14C30 8.5 25.5 4 20 4C14.5 4 10 8.5 10 14V40" stroke="#231F20" strokeWidth="3.5" strokeLinecap="round" />
  </svg>
);

export const BinderClipObj: React.FC<{ className?: string }> = ({ className = "w-12 h-14" }) => (
  <svg viewBox="0 0 56 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    <path d="M18 26L14 10C14 6 22 6 22 10L24 26" stroke="#231F20" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M38 26L42 10C42 6 34 6 34 10L32 26" stroke="#231F20" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M12 26H44L48 54H8L12 26Z" fill="#231F20" stroke="#231F20" strokeWidth="2" strokeLinejoin="round" />
    <rect x="16" y="48" width="24" height="4" rx="2" fill="#D8CFC7" />
  </svg>
);

export const InvoiceSheet: React.FC<{ className?: string }> = ({ className = "w-24 h-28" }) => (
  <svg viewBox="0 0 96 112" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="GST Invoice document">
    <rect x="12" y="10" width="74" height="94" rx="6" fill="#FFFFFF" stroke="#231F20" strokeWidth="2.2" />
    <rect x="12" y="10" width="74" height="22" rx="5" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.2" />
    <text x="20" y="25" fill="#231F20" fontFamily="Anton, sans-serif" fontSize="12">GST INVOICE</text>
    <path d="M20 44H76M20 54H64M20 64H70" stroke="#D8CFC7" strokeWidth="3" strokeLinecap="round" />
    <rect x="20" y="76" width="56" height="18" rx="4" fill="#D7F7E3" stroke="#231F20" strokeWidth="1.5" />
    <text x="26" y="88" fill="#231F20" fontFamily="JetBrains Mono, monospace" fontSize="9" fontWeight="700">₹45,000</text>
  </svg>
);

export const ChecklistClipboard: React.FC<{ className?: string }> = ({ className = "w-24 h-28" }) => (
  <svg viewBox="0 0 96 116" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Checklist clipboard">
    <rect x="10" y="16" width="76" height="92" rx="10" fill="#D8CFC7" stroke="#231F20" strokeWidth="2.4" />
    <rect x="18" y="24" width="60" height="76" rx="4" fill="#FFFFFF" stroke="#231F20" strokeWidth="2" />
    <rect x="32" y="8" width="32" height="16" rx="5" fill="#3A3536" stroke="#231F20" strokeWidth="2.2" />
    {[40, 56, 72, 88].map((y, idx) => (
      <g key={y}>
        <rect x="25" y={y - 6} width="10" height="10" rx="2.5" fill={idx < 3 ? "#22D36C" : "#F2DF3F"} stroke="#231F20" strokeWidth="1.5" />
        <path d={`M40 ${y - 1}H68`} stroke="#231F20" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    ))}
  </svg>
);

export const RubberStampObj: React.FC<{ className?: string }> = ({ className = "w-20 h-20" }) => (
  <svg viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Approval rubber stamp">
    <circle cx="42" cy="22" r="14" fill="#FA5A00" stroke="#231F20" strokeWidth="2.4" />
    <path d="M35 34L32 50H52L49 34" fill="#EEE5DB" stroke="#231F20" strokeWidth="2.2" />
    <rect x="12" y="50" width="60" height="14" rx="4" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.4" />
    <rect x="16" y="64" width="52" height="7" rx="2" fill="#231F20" />
  </svg>
);

export const DSLRCamera: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 104 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="DSLR Camera">
    <rect x="10" y="24" width="84" height="50" rx="10" fill="#231F20" />
    <path d="M34 24L40 12H64L70 24" fill="#3A3536" stroke="#231F20" strokeWidth="2.2" />
    <rect x="18" y="18" width="12" height="6" rx="2" fill="#FA5A00" />
    <circle cx="52" cy="49" r="20" fill="#D8CFC7" stroke="#231F20" strokeWidth="2.4" />
    <circle cx="52" cy="49" r="14" fill="#3A3536" stroke="#231F20" strokeWidth="2" />
    <circle cx="52" cy="49" r="8" fill="#8FCDEE" stroke="#231F20" strokeWidth="1.8" />
    <circle cx="49" cy="46" r="2.5" fill="#FFFFFF" />
  </svg>
);

export const HighlighterPen: React.FC<{ className?: string }> = ({ className = "w-20 h-10" }) => (
  <svg viewBox="0 0 100 36" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Highlighter marker">
    <rect x="12" y="8" width="62" height="20" rx="5" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.2" />
    <rect x="74" y="11" width="10" height="14" fill="#231F20" />
    <path d="M84 12L94 15V21L84 24V12Z" fill="#22D36C" stroke="#231F20" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export const DeskPlant: React.FC<{ className?: string }> = ({ className = "w-16 h-20" }) => (
  <svg viewBox="0 0 72 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Potted desk plant">
    <path d="M36 46C24 38 14 26 20 14C30 18 36 30 36 46Z" fill="#22D36C" stroke="#231F20" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M36 46C48 38 58 26 52 14C42 18 36 30 36 46Z" fill="#22D36C" stroke="#231F20" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M36 46C30 32 30 16 36 6C42 16 42 32 36 46Z" fill="#22D36C" stroke="#231F20" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M20 46H52L48 78H24L20 46Z" fill="#FA5A00" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
    <rect x="17" y="42" width="38" height="8" rx="3" fill="#F4F0E8" stroke="#231F20" strokeWidth="2.2" />
  </svg>
);

export const DeadlineCalendar: React.FC<{ className?: string }> = ({ className = "w-20 h-20" }) => (
  <svg viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Deadline calendar">
    <rect x="8" y="14" width="68" height="62" rx="8" fill="#FFFFFF" stroke="#231F20" strokeWidth="2.4" />
    <path d="M8 22C8 17.5 11.5 14 16 14H68C72.5 14 76 17.5 76 22V32H8V22Z" fill="#FA5A00" stroke="#231F20" strokeWidth="2.4" />
    <rect x="22" y="8" width="6" height="12" rx="3" fill="#231F20" />
    <rect x="56" y="8" width="6" height="12" rx="3" fill="#231F20" />
    <text x="26" y="61" fill="#231F20" fontFamily="Anton, sans-serif" fontSize="26">15</text>
    <circle cx="58" cy="56" r="7" fill="#F2DF3F" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const ProjectFolder: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 100 80" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Organised project folder">
    <path d="M8 18C8 14 11 11 15 11H38L44 18H85C89 18 92 21 92 25V66C92 70 89 73 85 73H15C11 73 8 70 8 66V18Z" fill="#8FCDEE" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
    <rect x="16" y="22" width="68" height="10" rx="2" fill="#FFFFFF" stroke="#231F20" strokeWidth="1.8" />
    <path d="M8 30H92V66C92 70 89 73 85 73H15C11 73 8 70 8 66V30Z" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
  </svg>
);

export const TakeawayCoffeeCup: React.FC<{ className?: string }> = ({ className = "w-14 h-20" }) => (
  <svg viewBox="0 0 64 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Takeaway coffee cup">
    <path d="M14 24H50L45 78H19L14 24Z" fill="#F4F0E8" stroke="#231F20" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M16 40H48L46.5 58H17.5L16 40Z" fill="#D8CFC7" stroke="#231F20" strokeWidth="2" />
    <rect x="11" y="16" width="42" height="8" rx="3" fill="#231F20" />
    <path d="M16 16L20 10H44L48 16" fill="#3A3536" stroke="#231F20" strokeWidth="2" />
  </svg>
);

/* 14 Additional Unique Freelancer Workspace, Business, Creative & Lifestyle Objects */

export const MechanicalKeyboard: React.FC<{ className?: string }> = ({ className = "w-32 h-16" }) => (
  <svg viewBox="0 0 144 68" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Compact mechanical keyboard">
    <rect x="6" y="10" width="132" height="52" rx="8" fill="#231F20" />
    <rect x="10" y="12" width="124" height="44" rx="6" fill="#EEE5DB" stroke="#231F20" strokeWidth="2" />
    {/* Keycaps rows */}
    <rect x="15" y="17" width="12" height="8" rx="2" fill="#FA5A00" stroke="#231F20" strokeWidth="1.2" />
    {[31, 45, 59, 73, 87, 101, 115].map((x) => (
      <rect key={x} x={x} y="17" width="11" height="8" rx="2" fill="#FFFFFF" stroke="#231F20" strokeWidth="1.2" />
    ))}
    {[15, 29, 43, 57, 71, 85, 99, 113].map((x) => (
      <rect key={x} x={x} y="29" width="11" height="8" rx="2" fill="#FFFFFF" stroke="#231F20" strokeWidth="1.2" />
    ))}
    <rect x="15" y="41" width="18" height="8" rx="2" fill="#8FCDEE" stroke="#231F20" strokeWidth="1.2" />
    <rect x="37" y="41" width="58" height="8" rx="2" fill="#F2DF3F" stroke="#231F20" strokeWidth="1.2" />
    <rect x="99" y="41" width="27" height="8" rx="2" fill="#8FCDEE" stroke="#231F20" strokeWidth="1.2" />
  </svg>
);

export const WirelessMouse: React.FC<{ className?: string }> = ({ className = "w-14 h-20" }) => (
  <svg viewBox="0 0 60 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Wireless mouse">
    <rect x="10" y="8" width="40" height="72" rx="20" fill="#FBF8F2" stroke="#231F20" strokeWidth="2.4" />
    <path d="M10 38H50M30 8V38" stroke="#231F20" strokeWidth="2" />
    <rect x="26" y="18" width="8" height="14" rx="4" fill="#FA5A00" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const PodcastMicrophone: React.FC<{ className?: string }> = ({ className = "w-16 h-24" }) => (
  <svg viewBox="0 0 72 104" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Studio microphone">
    <rect x="22" y="10" width="28" height="44" rx="14" fill="#3A3536" stroke="#231F20" strokeWidth="2.4" />
    <path d="M24 24H48M24 32H48M24 40H48" stroke="#D8CFC7" strokeWidth="2" />
    <path d="M14 42C14 55 24 64 36 64C48 64 58 55 58 42" stroke="#231F20" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M36 64V88M22 88H50" stroke="#231F20" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

export const DrawingTabletStylus: React.FC<{ className?: string }> = ({ className = "w-28 h-20" }) => (
  <svg viewBox="0 0 120 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Drawing tablet and stylus">
    <rect x="8" y="14" width="92" height="60" rx="8" fill="#231F20" />
    <rect x="22" y="20" width="70" height="48" rx="4" fill="#8FCDEE" stroke="#3A3536" strokeWidth="1.5" />
    <circle cx="15" cy="44" r="3" fill="#F2DF3F" />
    {/* Stylus */}
    <path d="M90 66L114 22" stroke="#FA5A00" strokeWidth="6" strokeLinecap="round" />
    <path d="M90 66L114 22" stroke="#231F20" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const ExternalSSD: React.FC<{ className?: string }> = ({ className = "w-20 h-14" }) => (
  <svg viewBox="0 0 88 56" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Portable external SSD">
    <rect x="8" y="10" width="72" height="36" rx="8" fill="#5B4EF0" stroke="#231F20" strokeWidth="2.4" />
    <rect x="14" y="16" width="38" height="24" rx="4" fill="#231F20" />
    <circle cx="66" cy="28" r="4" fill="#22D36C" />
  </svg>
);

export const DeskLamp: React.FC<{ className?: string }> = ({ className = "w-20 h-24" }) => (
  <svg viewBox="0 0 88 104" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Studio desk lamp">
    <path d="M22 92H60" stroke="#231F20" strokeWidth="6" strokeLinecap="round" />
    <path d="M40 90L24 52L46 22" stroke="#231F20" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M40 16L68 28L56 44L34 32L40 16Z" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
    <circle cx="46" cy="22" r="4" fill="#FA5A00" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const StopwatchTimer: React.FC<{ className?: string }> = ({ className = "w-16 h-20" }) => (
  <svg viewBox="0 0 72 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Sprint stopwatch">
    <rect x="30" y="6" width="12" height="8" rx="2" fill="#231F20" />
    <circle cx="36" cy="46" r="28" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.5" />
    <circle cx="36" cy="46" r="21" fill="#FFFFFF" stroke="#231F20" strokeWidth="1.8" />
    <path d="M36 46V32M36 46L46 52" stroke="#FA5A00" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);

export const TravelPassport: React.FC<{ className?: string }> = ({ className = "w-20 h-24" }) => (
  <svg viewBox="0 0 84 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Travel passport and boarding pass">
    {/* Boarding pass peeking out */}
    <rect x="26" y="8" width="44" height="60" rx="4" fill="#FBF8F2" stroke="#231F20" strokeWidth="2" transform="rotate(8 48 38)" />
    <rect x="12" y="20" width="54" height="72" rx="6" fill="#5B4EF0" stroke="#231F20" strokeWidth="2.4" />
    <circle cx="39" cy="50" r="11" stroke="#F2DF3F" strokeWidth="2" />
    <path d="M28 50H50M39 39V61" stroke="#F2DF3F" strokeWidth="1.6" />
    <text x="20" y="78" fill="#F2DF3F" fontFamily="Anton, sans-serif" fontSize="9">PASSPORT</text>
  </svg>
);

export const WaterBottle: React.FC<{ className?: string }> = ({ className = "w-12 h-24" }) => (
  <svg viewBox="0 0 56 104" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Insulated water bottle">
    <rect x="20" y="8" width="16" height="10" rx="3" fill="#231F20" />
    <path d="M16 24C16 20 20 18 28 18C36 18 40 20 40 24V90C40 94 36 96 28 96C20 96 16 94 16 90V24Z" fill="#8FCDEE" stroke="#231F20" strokeWidth="2.4" />
    <rect x="16" y="46" width="24" height="18" fill="#F2DF3F" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const SunglassesObj: React.FC<{ className?: string }> = ({ className = "w-24 h-12" }) => (
  <svg viewBox="0 0 112 48" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Sunglasses">
    <path d="M8 14H48L44 36C43 40 38 42 28 42C16 42 12 38 10 30L8 14Z" fill="#231F20" stroke="#231F20" strokeWidth="2" />
    <path d="M64 14H104L102 30C100 38 96 42 84 42C74 42 69 40 68 36L64 14Z" fill="#231F20" stroke="#231F20" strokeWidth="2" />
    <path d="M46 18H66" stroke="#FA5A00" strokeWidth="4" strokeLinecap="round" />
    <path d="M16 20L24 32M72 20L80 32" stroke="#F4F0E8" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
  </svg>
);

export const PaintBrushPalette: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 104 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Designer colour palette and brush">
    <path d="M14 44C14 24 32 12 56 12C76 12 90 24 90 40C90 52 78 56 70 54C64 52 62 60 66 66C70 72 60 76 48 76C26 76 14 62 14 44Z" fill="#EEE5DB" stroke="#231F20" strokeWidth="2.4" />
    <circle cx="34" cy="34" r="6" fill="#FA5A00" stroke="#231F20" strokeWidth="1.5" />
    <circle cx="52" cy="26" r="6" fill="#F2DF3F" stroke="#231F20" strokeWidth="1.5" />
    <circle cx="70" cy="34" r="6" fill="#22D36C" stroke="#231F20" strokeWidth="1.5" />
    <circle cx="34" cy="54" r="6" fill="#F37EE5" stroke="#231F20" strokeWidth="1.5" />
    <path d="M68 68L96 18" stroke="#5B4EF0" strokeWidth="5" strokeLinecap="round" />
  </svg>
);

export const Clapperboard: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 104 88" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Video production clapperboard">
    <rect x="12" y="34" width="80" height="46" rx="6" fill="#231F20" />
    <path d="M14 28L90 14L93 26L17 40L14 28Z" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.2" />
    <path d="M28 25L36 36M50 21L58 32M72 17L80 28" stroke="#231F20" strokeWidth="3.5" />
    <path d="M22 48H82M22 58H64M22 68H50" stroke="#F4F0E8" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const BriefcaseObj: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 100 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Freelancer leather briefcase">
    <path d="M36 22V14C36 11 39 10 42 10H58C61 10 64 11 64 14V22" stroke="#231F20" strokeWidth="4" strokeLinecap="round" />
    <rect x="10" y="22" width="80" height="54" rx="10" fill="#FA5A00" stroke="#231F20" strokeWidth="2.5" />
    <path d="M10 42H90" stroke="#231F20" strokeWidth="2.4" />
    <rect x="42" y="36" width="16" height="12" rx="3" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
  </svg>
);

export const CreditCardWallet: React.FC<{ className?: string }> = ({ className = "w-24 h-20" }) => (
  <svg viewBox="0 0 100 84" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Wallet and payment card">
    <rect x="20" y="10" width="64" height="40" rx="6" fill="#22D36C" stroke="#231F20" strokeWidth="2.2" transform="rotate(-6 52 30)" />
    <rect x="12" y="26" width="76" height="48" rx="10" fill="#231F20" />
    <rect x="58" y="42" width="32" height="16" rx="6" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
    <circle cx="68" cy="50" r="3" fill="#231F20" />
  </svg>
);


/* 6 Additional Unique Freelancer Objects for Hero Pockets (Zero Repeats) */

export const WebcamObj: React.FC<{ className?: string }> = ({ className = "w-16 h-16" }) => (
  <svg viewBox="0 0 76 76" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Studio webcam">
    {/* Clip stand */}
    <path d="M24 54L18 68H58L52 54" fill="#3A3536" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
    {/* Camera body */}
    <rect x="12" y="16" width="52" height="38" rx="12" fill="#231F20" />
    {/* Glass lens & ring */}
    <circle cx="38" cy="35" r="13" fill="#F4F0E8" stroke="#231F20" strokeWidth="2" />
    <circle cx="38" cy="35" r="8" fill="#8FCDEE" stroke="#231F20" strokeWidth="2" />
    <circle cx="35" cy="32" r="2.2" fill="#FFFFFF" />
    {/* Recording LED */}
    <circle cx="56" cy="24" r="2.5" fill="#22D36C" />
  </svg>
);

export const USBFlashDrive: React.FC<{ className?: string }> = ({ className = "w-16 h-10" }) => (
  <svg viewBox="0 0 88 44" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="USB flash drive">
    {/* Metal connector */}
    <rect x="6" y="12" width="18" height="20" rx="2" fill="#D8CFC7" stroke="#231F20" strokeWidth="2.2" />
    <rect x="11" y="16" width="6" height="4" fill="#231F20" />
    <rect x="11" y="24" width="6" height="4" fill="#231F20" />
    {/* Drive body */}
    <rect x="24" y="8" width="56" height="28" rx="6" fill="#FA5A00" stroke="#231F20" strokeWidth="2.4" />
    <circle cx="68" cy="22" r="4" fill="#F4F0E8" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const ChargingCable: React.FC<{ className?: string }> = ({ className = "w-20 h-16" }) => (
  <svg viewBox="0 0 96 72" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Coiled USB-C charging cable">
    {/* Coiled cord */}
    <ellipse cx="44" cy="40" rx="26" ry="18" stroke="#231F20" strokeWidth="5" />
    <ellipse cx="44" cy="40" rx="26" ry="18" stroke="#5B4EF0" strokeWidth="2.2" />
    {/* Connector plug */}
    <path d="M68 28L82 18" stroke="#231F20" strokeWidth="5" strokeLinecap="round" />
    <rect x="76" y="10" width="12" height="10" rx="2" transform="rotate(-35 76 10)" fill="#F2DF3F" stroke="#231F20" strokeWidth="2" />
  </svg>
);

export const RulerObj: React.FC<{ className?: string }> = ({ className = "w-28 h-10" }) => (
  <svg viewBox="0 0 132 40" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Wooden design ruler">
    <rect x="6" y="8" width="120" height="24" rx="4" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.4" />
    {[18, 30, 42, 54, 66, 78, 90, 102, 114].map((x, idx) => (
      <path
        key={x}
        d={`M${x} 8V${idx % 2 === 0 ? 18 : 14}`}
        stroke="#231F20"
        strokeWidth="2"
        strokeLinecap="round"
      />
    ))}
  </svg>
);

export const WristwatchObj: React.FC<{ className?: string }> = ({ className = "w-14 h-20" }) => (
  <svg viewBox="0 0 64 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Freelancer wristwatch">
    {/* Straps */}
    <rect x="20" y="6" width="24" height="22" rx="4" fill="#3A3536" stroke="#231F20" strokeWidth="2.2" />
    <rect x="20" y="68" width="24" height="22" rx="4" fill="#3A3536" stroke="#231F20" strokeWidth="2.2" />
    {/* Watch case */}
    <circle cx="32" cy="48" r="20" fill="#D8CFC7" stroke="#231F20" strokeWidth="2.4" />
    <circle cx="32" cy="48" r="15" fill="#FBF8F2" stroke="#231F20" strokeWidth="1.8" />
    {/* Hands */}
    <path d="M32 48V38M32 48L40 52" stroke="#FA5A00" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="32" cy="48" r="2" fill="#231F20" />
  </svg>
);

export const BusinessCardStack: React.FC<{ className?: string }> = ({ className = "w-24 h-16" }) => (
  <svg viewBox="0 0 104 68" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Freelancer business cards">
    <rect x="14" y="14" width="76" height="44" rx="6" fill="#8FCDEE" stroke="#231F20" strokeWidth="2" transform="rotate(-6 52 36)" />
    <rect x="12" y="12" width="76" height="44" rx="6" fill="#FBF8F2" stroke="#231F20" strokeWidth="2.4" />
    <rect x="20" y="20" width="14" height="14" rx="3" fill="#22D36C" stroke="#231F20" strokeWidth="1.6" />
    <path d="M40 24H76M40 32H68M20 44H56" stroke="#231F20" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);


/* 4 Additional Unique Freelancer Objects Flanking Hero CTAs (Zero Repeats) */

export const BackpackObj: React.FC<{ className?: string }> = ({ className = "w-20 h-24" }) => (
  <svg viewBox="0 0 88 104" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Freelancer laptop backpack">
    {/* Top handle */}
    <path d="M34 18V12C34 9 38 8 44 8C50 8 54 9 54 12V18" stroke="#231F20" strokeWidth="4" strokeLinecap="round" />
    {/* Main bag */}
    <rect x="14" y="18" width="60" height="76" rx="16" fill="#5B4EF0" stroke="#231F20" strokeWidth="2.5" />
    {/* Front zip pocket */}
    <rect x="22" y="50" width="44" height="34" rx="8" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.2" />
    <path d="M26 60H62" stroke="#231F20" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="44" cy="60" r="3" fill="#FA5A00" stroke="#231F20" strokeWidth="1.5" />
    {/* Badge patch */}
    <rect x="34" y="28" width="20" height="12" rx="3" fill="#22D36C" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);

export const CalculatorObj: React.FC<{ className?: string }> = ({ className = "w-16 h-20" }) => (
  <svg viewBox="0 0 76 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Project estimate calculator">
    <rect x="10" y="8" width="56" height="80" rx="8" fill="#3A3536" stroke="#231F20" strokeWidth="2.5" />
    {/* LCD screen */}
    <rect x="18" y="16" width="40" height="18" rx="3" fill="#D7F7E3" stroke="#231F20" strokeWidth="1.8" />
    <text x="28" y="29" fill="#231F20" fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="700">₹85k</text>
    {/* Keys */}
    {[42, 56, 70].map((y) =>
      [18, 33, 48].map((x, idx) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="10"
          height="9"
          rx="2"
          fill={y === 70 && idx === 2 ? "#FA5A00" : "#F4F0E8"}
          stroke="#231F20"
          strokeWidth="1.4"
        />
      ))
    )}
  </svg>
);

export const MemoryCardObj: React.FC<{ className?: string }> = ({ className = "w-14 h-18" }) => (
  <svg viewBox="0 0 64 80" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="SD memory card">
    <path d="M12 16L22 8H52V72H12V16Z" fill="#231F20" stroke="#231F20" strokeWidth="2.4" strokeLinejoin="round" />
    <rect x="18" y="28" width="28" height="36" rx="3" fill="#8FCDEE" stroke="#F4F0E8" strokeWidth="1.5" />
    <text x="22" y="45" fill="#231F20" fontFamily="Anton, sans-serif" fontSize="11">128GB</text>
    <path d="M22 54H40" stroke="#FA5A00" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const PortableStandObj: React.FC<{ className?: string }> = ({ className = "w-24 h-18" }) => (
  <svg viewBox="0 0 104 76" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Portable laptop stand">
    <path d="M16 58L48 16L88 58" stroke="#231F20" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 58L48 16L88 58" stroke="#D8CFC7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M24 58H80" stroke="#FA5A00" strokeWidth="4" strokeLinecap="round" />
    <rect x="42" y="12" width="12" height="8" rx="2" fill="#F2DF3F" stroke="#231F20" strokeWidth="1.8" />
  </svg>
);


/* Security & Legal Physical Objects */

export const PadlockObj: React.FC<{ className?: string }> = ({ className = "w-16 h-20" }) => (
  <svg viewBox="0 0 76 96" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Physical security padlock">
    <path d="M22 42V28C22 18 29 12 38 12C47 12 54 18 54 28V42" stroke="#231F20" strokeWidth="7" strokeLinecap="round" />
    <path d="M22 42V28C22 18 29 12 38 12C47 12 54 18 54 28V42" stroke="#D8CFC7" strokeWidth="3" strokeLinecap="round" />
    <rect x="12" y="40" width="52" height="44" rx="10" fill="#F2DF3F" stroke="#231F20" strokeWidth="2.5" />
    <circle cx="38" cy="59" r="5.5" fill="#231F20" />
    <path d="M38 63V73" stroke="#231F20" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

export const AccessCardObj: React.FC<{ className?: string }> = ({ className = "w-24 h-16" }) => (
  <svg viewBox="0 0 104 68" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Security access badge">
    <rect x="8" y="10" width="88" height="50" rx="8" fill="#8FCDEE" stroke="#231F20" strokeWidth="2.4" />
    <rect x="16" y="20" width="22" height="26" rx="4" fill="#FBF8F2" stroke="#231F20" strokeWidth="1.8" />
    <circle cx="27" cy="29" r="4" fill="#FA5A00" />
    <path d="M21 41C23 37 31 37 33 41" stroke="#231F20" strokeWidth="2" strokeLinecap="round" />
    <path d="M46 24H84M46 34H76M46 44H68" stroke="#231F20" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const SignedContractObj: React.FC<{ className?: string }> = ({ className = "w-24 h-28" }) => (
  <svg viewBox="0 0 96 112" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Signed contract document">
    <rect x="12" y="10" width="72" height="92" rx="6" fill="#FFFFFF" stroke="#231F20" strokeWidth="2.4" />
    <rect x="20" y="18" width="38" height="8" rx="2" fill="#231F20" />
    <path d="M20 36H74M20 46H70M20 56H62M20 66H74" stroke="#D8CFC7" strokeWidth="3" strokeLinecap="round" />
    {/* Signature scribble */}
    <path d="M22 86C28 76 34 90 40 82C46 74 50 88 58 82" stroke="#5B4EF0" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="70" cy="84" r="9" fill="#22D36C" stroke="#231F20" strokeWidth="2" />
    <path d="M66 84L69 87L74 81" stroke="#231F20" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
