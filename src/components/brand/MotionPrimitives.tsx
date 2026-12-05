import React, { useRef } from "react";
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useSpring,
} from "framer-motion";

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

export const VIEWPORT_ONCE = { once: true, amount: "some" } as const;

/**
 * Top reading/scroll progress bar using transform scaleX only (no layout thrashing).
 */
export const ScrollProgressBar: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const shouldReduce = useReducedMotion();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });

  if (shouldReduce) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: "0% 50%" }}
      className="fixed top-0 left-0 right-0 z-50 h-[3px] bg-kesari pointer-events-none"
    />
  );
};

/**
 * Masked upward line reveal for editorial headlines.
 * Observes the outer static wrapper so transformed children never miss IntersectionObserver.
 */
export const MaskedLineReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className = "" }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, amount: "some" });
  const shouldReduce = useReducedMotion();

  if (shouldReduce) {
    return <span className={`block ${className}`}>{children}</span>;
  }

  return (
    <span ref={ref} className={`block overflow-hidden ${className}`}>
      <motion.span
        initial={{ y: "100%" }}
        animate={isInView ? { y: "0%" } : { y: "100%" }}
        transition={{ duration: 0.6, delay, ease: EASE_OUT }}
        className="block"
      >
        {children}
      </motion.span>
    </span>
  );
};

/**
 * Colour-block wipe highlight behind key words.
 */
export const ColourWipeHighlight: React.FC<{
  children: React.ReactNode;
  colorClass?: string;
  delay?: number;
  className?: string;
}> = ({ children, colorClass = "bg-haldi", delay = 0.2, className = "" }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, amount: "some" });
  const shouldReduce = useReducedMotion();

  return (
    <span ref={ref} className={`relative inline-block px-2 ${className}`}>
      <motion.span
        aria-hidden="true"
        initial={{ scaleX: shouldReduce ? 1 : 0 }}
        animate={isInView || shouldReduce ? { scaleX: 1 } : { scaleX: 0 }}
        transition={{ duration: 0.5, delay, ease: EASE_OUT }}
        style={{ transformOrigin: "0% 50%" }}
        className={`absolute inset-0 -z-0 rounded-[4px] ${colorClass}`}
      />
      <span className="relative z-10">{children}</span>
    </span>
  );
};

/**
 * Scroll-triggered stamp landing animation.
 */
export const StampReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0.2, className = "" }) => {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: "some" });
  const shouldReduce = useReducedMotion();

  return (
    <motion.div
      ref={ref}
      initial={shouldReduce ? { opacity: 1 } : { opacity: 0, scale: 1.25, rotate: -12 }}
      animate={
        isInView || shouldReduce
          ? { opacity: 1, scale: 1, rotate: -6 }
          : { opacity: 0, scale: 1.25, rotate: -12 }
      }
      transition={{ duration: 0.45, delay, ease: EASE_SPRING }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
