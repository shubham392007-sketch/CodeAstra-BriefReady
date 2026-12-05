import React, { useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, FileText, MessageSquare } from "lucide-react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  SampleDataBadge,
  StatusBadge,
  Sticker,
} from "@/components/brand/Sticker";
import { RotatingBadge } from "@/components/brand/RotatingBadge";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  BackpackObj,
  BusinessCardStack,
  CalculatorObj,
  CeramicCoffeeMug,
  ChargingCable,
  ClientSmartphone,
  DeskLamp,
  DrawingTabletStylus,
  ExternalSSD,
  InvoiceSheet,
  MechanicalKeyboard,
  MemoryCardObj,
  PortableStandObj,
  RulerObj,
  SpiralNotebook,
  StickyNoteStack,
  StudioHeadphones,
  TravelPassport,
  USBFlashDrive,
  WebcamObj,
  WirelessMouse,
  WoodenPencil,
  WristwatchObj,
} from "@/components/brand/FreelancerObjects";
import { EASE_OUT, EASE_SPRING } from "@/components/brand/MotionPrimitives";

const HEADLINE_LINES = [
  "VAGUE REQUESTS",
  "DESERVE BETTER",
  "THAN A GUESS.",
];

export const Hero: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const shouldReduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });

  const headlineY = useTransform(scrollYProgress, [0, 1], [0, shouldReduce ? 0 : -24]);
  const previewY = useTransform(scrollYProgress, [0, 1], [0, shouldReduce ? 0 : -8]);

  return (
    <section
      id="top"
      ref={sectionRef}
      className="relative overflow-hidden pt-8 pb-16 sm:pt-12 sm:pb-24 lg:pt-14 lg:pb-28"
    >
      {/* Non-overlapping spacious left-margin freelancer objects */}
      <FloatingObject
        depth="midground"
        floatDuration={6.4}
        floatY={6}
        baseRotate={-8}
        mouseStrength={8}
        tooltip="Studio Desk Lamp"
        className="absolute top-12 left-6 hidden xl:block"
      >
        <DeskLamp className="h-24 w-20" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={5.8}
        floatY={7}
        baseRotate={-6}
        mouseStrength={9}
        tooltip="Mechanical Keyboard"
        className="absolute top-48 left-6 hidden xl:block"
      >
        <MechanicalKeyboard className="h-16 w-32" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={6.9}
        floatY={5}
        baseRotate={12}
        mouseStrength={7}
        tooltip="Wireless Mouse"
        className="absolute top-72 left-20 hidden xl:block"
      >
        <WirelessMouse className="h-16 w-12" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={5.6}
        floatY={6}
        baseRotate={-10}
        mouseStrength={8}
        tooltip="HD Studio Webcam"
        className="absolute top-[240px] left-[16%] hidden lg:block"
      >
        <WebcamObj className="h-14 w-14" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={6.3}
        floatY={6}
        baseRotate={-14}
        mouseStrength={8}
        tooltip="Design Ruler"
        className="absolute top-[360px] left-[5%] hidden lg:block"
      >
        <RulerObj className="h-9 w-24" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={5.9}
        floatY={5}
        baseRotate={18}
        mouseStrength={8}
        tooltip="USB Flash Drive"
        className="absolute top-[385px] left-[20%] hidden xl:block"
      >
        <USBFlashDrive className="h-9 w-16" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={6.4}
        floatY={6}
        baseRotate={-7}
        mouseStrength={8}
        tooltip="Laptop Backpack"
        className="absolute top-[470px] left-[5%] hidden lg:block"
      >
        <BackpackObj className="h-20 w-16" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={5.8}
        floatY={5}
        baseRotate={9}
        mouseStrength={8}
        tooltip="Estimate Calculator"
        className="absolute top-[485px] left-[19%] hidden xl:block"
      >
        <CalculatorObj className="h-16 w-14" />
      </FloatingObject>

      {/* Non-overlapping spacious right-margin freelancer objects */}
      <FloatingObject
        depth="midground"
        floatDuration={6.2}
        floatY={7}
        baseRotate={8}
        mouseStrength={8}
        tooltip="Drawing Tablet & Stylus"
        className="absolute top-14 right-6 hidden xl:block"
      >
        <DrawingTabletStylus className="h-20 w-28" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={5.5}
        floatY={7}
        baseRotate={-6}
        mouseStrength={9}
        tooltip="Click for sample note"
        interactiveTitle="Freelancer Note"
        interactiveBody="Confirm UPI + COD rules before Sprint 1 kicks off."
        className="absolute top-44 right-10 hidden lg:block"
      >
        <SpiralNotebook className="h-24 w-20" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={6.7}
        floatY={6}
        baseRotate={10}
        mouseStrength={8}
        tooltip="Remote Freelancer Passport"
        className="absolute top-72 right-6 hidden xl:block"
      >
        <TravelPassport className="h-20 w-16" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={5.7}
        floatY={6}
        baseRotate={12}
        mouseStrength={8}
        tooltip="Freelancer Wristwatch"
        className="absolute top-[235px] right-[16%] hidden lg:block"
      >
        <WristwatchObj className="h-18 w-12" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={6.5}
        floatY={6}
        baseRotate={-8}
        mouseStrength={8}
        tooltip="Business Cards"
        className="absolute top-[375px] right-[18%] hidden xl:block"
      >
        <BusinessCardStack className="h-14 w-20" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={6.1}
        floatY={5}
        baseRotate={-12}
        mouseStrength={7}
        tooltip="USB-C Cable"
        className="absolute top-[365px] right-[5%] hidden lg:block"
      >
        <ChargingCable className="h-14 w-18" />
      </FloatingObject>

      <FloatingObject
        depth="midground"
        floatDuration={6.6}
        floatY={5}
        baseRotate={-9}
        mouseStrength={8}
        tooltip="128GB Memory Card"
        className="absolute top-[485px] right-[20%] hidden xl:block"
      >
        <MemoryCardObj className="h-14 w-12" />
      </FloatingObject>

      <FloatingObject
        depth="foreground"
        floatDuration={6.0}
        floatY={6}
        baseRotate={8}
        mouseStrength={8}
        tooltip="Portable Laptop Stand"
        className="absolute top-[475px] right-[6%] hidden lg:block"
      >
        <PortableStandObj className="h-14 w-20" />
      </FloatingObject>

      <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {/* Headline Block */}
        <motion.div
          style={{ y: headlineY }}
          className="relative mx-auto max-w-[820px] text-center"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.65, rotate: -10 }}
            animate={{ opacity: 1, scale: 1, rotate: -4 }}
            transition={{ duration: 0.45, delay: 0.08, ease: EASE_SPRING }}
            className="mb-5 inline-block"
          >
            <Sticker color="mor" rotate={-4}>
              FOR FREELANCERS &amp; AGENCIES
            </Sticker>
          </motion.div>

          <h1
            aria-label="Vague requests deserve better than a guess."
            className="font-display-tight text-[clamp(52px,8.2vw,120px)] leading-[0.94] tracking-[-0.005em] text-ink"
          >
            {HEADLINE_LINES.map((line, i) => (
              <span key={line} className="block overflow-hidden">
                <motion.span
                  initial={{ y: "100%" }}
                  animate={{ y: "0%" }}
                  transition={{
                    duration: 0.65,
                    delay: 0.16 + i * 0.09,
                    ease: EASE_OUT,
                  }}
                  className="block"
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.46, ease: EASE_OUT }}
            className="mx-auto mt-6 max-w-[600px] font-body text-[17px] sm:text-[19px] font-semibold leading-[1.45] text-ink/90"
          >
            Turn messy WhatsApp chats, PDFs and emails into clear,
            evidence-backed project briefs.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.56, ease: EASE_OUT }}
            className="mt-8 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              to="/app/dashboard"
              className="group br-btn br-btn-haldi h-12 px-6 text-[13px] shadow-btn-lg"
            >
              <span>START A BRIEF</span>
              <ArrowRight
                size={16}
                strokeWidth={2.3}
                className="transition-transform duration-150 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
            <a
              href="#how-it-works"
              className="group br-btn br-btn-ghost h-12 px-6 text-[13px] bg-cream"
            >
              <span>SEE HOW IT WORKS</span>
              <ArrowDown
                size={16}
                strokeWidth={2.2}
                className="transition-transform duration-150 group-hover:translate-y-0.5"
                aria-hidden="true"
              />
            </a>
          </motion.div>
        </motion.div>

        {/* Freelancer Workspace Composition — Laptop Centrepiece */}
        <motion.div
          style={{ y: previewY }}
          className="relative mx-auto mt-16 sm:mt-20 max-w-[1200px]"
        >
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Left Floating Client Chat Card + Smartphone + Mug */}
            <motion.div
              initial={{ opacity: 0, x: -36, rotate: -6 }}
              animate={{ opacity: 1, x: 0, rotate: -2.5 }}
              transition={{ duration: 0.7, delay: 0.52, ease: EASE_OUT }}
              className="relative hidden sm:block lg:col-span-4"
            >
              <FloatingObject
                depth="foreground"
                floatDuration={5.2}
                floatY={7}
                baseRotate={-7}
                mouseStrength={9}
                tooltip="Sticky Note"
                className="absolute -top-11 -left-5 hidden md:block"
              >
                <StickyNoteStack label="Scope?" color="#F2DF3F" className="h-20 w-20" />
              </FloatingObject>

              <FloatingObject
                depth="foreground"
                floatDuration={6.1}
                floatY={8}
                baseRotate={7}
                mouseStrength={10}
                tooltip="Tap notification"
                interactiveTitle="WhatsApp Ping"
                interactiveBody="“Hey! Can we also add an admin dashboard + GST invoice?”"
                className="absolute -top-16 right-0 hidden md:block"
              >
                <ClientSmartphone badgeCount="3" className="h-36 w-24" />
              </FloatingObject>

              <div className="relative rounded-lg border-2 border-ink bg-[#FBF8F2] p-4 shadow-frame-haldi">
                <div className="mb-3 flex items-center justify-between border-b-[1.5px] border-ink/20 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border-[1.5px] border-ink bg-neem">
                      <MessageSquare size={14} strokeWidth={2.2} />
                    </span>
                    <span className="font-mono text-xs font-semibold text-ink">
                      client_whatsapp.txt
                    </span>
                  </div>
                  <SampleDataBadge />
                </div>

                <div className="space-y-2.5 font-ui text-[13px] leading-relaxed text-ink">
                  <p className="rounded-md bg-cream-2 p-2.5 border border-ink/20">
                    <span className="font-mono text-[11px] text-ink/60 mr-1.5">
                      ¶1
                    </span>
                    “We need{" "}
                    <mark className="ev-mark-confirmed">
                      users to sign up and log in
                    </mark>{" "}
                    to book events.”
                  </p>
                  <p className="rounded-md bg-cream-2 p-2.5 border border-ink/20">
                    <span className="font-mono text-[11px] text-ink/60 mr-1.5">
                      ¶2
                    </span>
                    “<mark className="ev-mark-unclear">Payment should be included</mark>{" "}
                    and launch is{" "}
                    <mark className="ev-mark-conflicting">next Friday</mark>.”
                  </p>
                  <p className="rounded-md bg-cream-2 p-2.5 border border-ink/20">
                    <span className="font-mono text-[11px] text-ink/60 mr-1.5">
                      ¶3
                    </span>
                    <span className="italic text-ink/70">
                      (client_email.pdf p.3 says “Launch in 6 weeks”)
                    </span>
                  </p>
                </div>

                <FloatingObject
                  depth="foreground"
                  floatDuration={5.8}
                  floatY={6}
                  baseRotate={-4}
                  mouseStrength={9}
                  tooltip="Chai / Coffee Break"
                  className="absolute -bottom-12 -left-6 hidden md:block"
                >
                  <CeramicCoffeeMug className="h-24 w-24" />
                </FloatingObject>
              </div>
            </motion.div>

            {/* Main Laptop Centrepiece */}
            <motion.div
              initial={{ opacity: 0, x: 36, rotate: 2 }}
              animate={{ opacity: 1, x: 0, rotate: 1 }}
              transition={{ duration: 0.7, delay: 0.42, ease: EASE_OUT }}
              className="relative lg:col-span-8"
            >
              <FloatingObject
                depth="foreground"
                floatDuration={6.8}
                floatY={8}
                baseRotate={-10}
                mouseStrength={9}
                tooltip="Studio Headphones"
                className="absolute -top-12 left-4 z-30 hidden sm:block"
              >
                <StudioHeadphones className="h-20 w-20" />
              </FloatingObject>

              <motion.div
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, delay: 0.76, ease: EASE_SPRING }}
                className="absolute -top-10 right-2 z-30 sm:-top-12 sm:right-6"
              >
                <RotatingBadge size={104} color="kesari" />
              </motion.div>

              <div className="relative">
                <div className="rounded-t-2xl border-2 border-ink bg-ink p-2.5 sm:p-3.5 shadow-card">
                  <div className="mx-auto mb-2 flex h-2 w-2 items-center justify-center rounded-full bg-ink-2">
                    <span className="h-1 w-1 rounded-full bg-mor" />
                  </div>

                  <div className="rounded-xl border border-ink bg-[#FBF8F2] p-4 sm:p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 items-center justify-center rounded-md border-[1.5px] border-ink bg-haldi">
                          <FileText size={15} strokeWidth={2.2} />
                        </span>
                        <span className="font-display text-lg uppercase tracking-wide text-ink">
                          Requirement Intelligence
                        </span>
                        <SampleDataBadge />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 font-ui text-[11px] font-semibold">
                        <span className="rounded-full border border-ink bg-cream-2 px-2.5 py-0.5">
                          ALL 24
                        </span>
                        <span className="rounded-full border border-ink bg-neem/40 px-2.5 py-0.5">
                          12 CONFIRMED
                        </span>
                        <span className="rounded-full border border-ink bg-haldi/60 px-2.5 py-0.5">
                          5 UNCLEAR
                        </span>
                        <span className="rounded-full border border-dashed border-ink bg-mor/50 px-2.5 py-0.5">
                          4 MISSING
                        </span>
                        <span className="rounded-full border border-ink bg-kesari/30 px-2.5 py-0.5">
                          3 CONFLICTING
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                      <div className="space-y-2.5 md:col-span-8">
                        <div className="flex items-center justify-between gap-3 rounded-md border-[1.5px] border-ink bg-cream p-3 shadow-sticker">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-ink/60">
                                R-01
                              </span>
                              <span className="truncate font-ui text-sm font-semibold text-ink">
                                User registration and login
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink/70">
                              Source: client_whatsapp.txt ¶1
                            </p>
                          </div>
                          <StatusBadge state="confirmed" size="sm" />
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-md border-[1.5px] border-ink bg-cream p-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-ink/60">
                                R-02
                              </span>
                              <span className="truncate font-ui text-sm font-semibold text-ink">
                                Payment gateway integration
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink/70">
                              Needs provider &amp; UPI / card scope
                            </p>
                          </div>
                          <StatusBadge state="unclear" size="sm" />
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-md border-[1.5px] border-dashed border-ink bg-cream p-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-ink/60">
                                R-03
                              </span>
                              <span className="truncate font-ui text-sm font-semibold text-ink">
                                Admin roles &amp; refund policy
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink/70">
                              No source — decision needed
                            </p>
                          </div>
                          <StatusBadge state="missing" size="sm" />
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-md border-[1.5px] border-ink bg-cream p-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-ink/60">
                                R-04
                              </span>
                              <span className="truncate font-ui text-sm font-semibold text-ink">
                                Target launch timeline
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-ink/70">
                              WhatsApp: “next Friday” vs PDF: “6 weeks”
                            </p>
                          </div>
                          <StatusBadge state="conflicting" size="sm" />
                        </div>
                      </div>

                      <div className="rounded-md border-[1.5px] border-ink bg-cream-2 p-3.5 md:col-span-4 flex flex-col justify-between">
                        <div>
                          <span className="font-ui text-[10px] font-bold uppercase tracking-wider text-ink/60">
                            EVIDENCE PANEL
                          </span>
                          <div className="mt-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5">
                            <p className="font-mono text-xs leading-relaxed text-ink">
                              “We need users to sign up and log in to book events.”
                            </p>
                            <p className="mt-2 font-mono text-[11px] text-jamun font-semibold">
                              — client_whatsapp.txt ¶1
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-ink/20 pt-2">
                          <span className="font-ui text-[10px] font-semibold uppercase text-ink/70">
                            FROM SOURCE
                          </span>
                          <span className="rounded bg-neem px-1.5 py-0.5 font-mono text-[9px] font-bold">
                            VERIFIED
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Laptop Base */}
                <div className="mx-auto h-4 w-[104%] -ml-[2%] rounded-b-xl border-2 border-t-0 border-ink bg-taupe shadow-btn">
                  <div className="mx-auto h-1.5 w-20 rounded-b-md bg-ink/35" />
                </div>

                <FloatingObject
                  depth="foreground"
                  floatDuration={6.5}
                  floatY={7}
                  baseRotate={8}
                  mouseStrength={9}
                  tooltip="Tap invoice"
                  interactiveTitle="Sample GST Invoice"
                  interactiveBody="Milestone 1 (40%): ₹18,000 + 18% GST — Scope approved."
                  className="absolute -bottom-10 right-6 hidden sm:block"
                >
                  <InvoiceSheet className="h-24 w-20" />
                </FloatingObject>

                <FloatingObject
                  depth="midground"
                  floatDuration={5.4}
                  floatY={5}
                  baseRotate={-16}
                  mouseStrength={7}
                  tooltip="Portable SSD"
                  className="absolute -bottom-8 left-10 hidden md:block"
                >
                  <ExternalSSD className="h-12 w-20" />
                </FloatingObject>

                <FloatingObject
                  depth="midground"
                  floatDuration={6.0}
                  floatY={5}
                  baseRotate={12}
                  mouseStrength={7}
                  className="absolute -bottom-7 left-40 hidden lg:block"
                >
                  <WoodenPencil className="h-6 w-20" />
                </FloatingObject>
              </div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
