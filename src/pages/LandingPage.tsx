import React from "react";
import { Header } from "@/components/marketing/Header";
import { Hero } from "@/components/marketing/Hero";
import { MarqueeRibbons } from "@/components/brand/Marquee";
import { ProblemSection } from "@/components/marketing/ProblemSection";
import { TransformationSection } from "@/components/marketing/TransformationSection";
import { HowItWorks } from "@/components/marketing/HowItWorks";
import { FourStates } from "@/components/marketing/FourStates";
import { FeatureShowcase } from "@/components/marketing/FeatureShowcase";
import { ProductPreview } from "@/components/marketing/ProductPreview";
import { SampleProjects } from "@/components/marketing/SampleProjects";
import { AskDemo } from "@/components/marketing/AskDemo";
import { Benefits } from "@/components/marketing/Benefits";
import { TestimonialsPlaceholder } from "@/components/marketing/TestimonialsPlaceholder";
import { Pricing } from "@/components/marketing/Pricing";
import { FAQ } from "@/components/marketing/FAQ";
import { ClosingCTA } from "@/components/marketing/ClosingCTA";
import { Footer } from "@/components/marketing/Footer";
import { ScrollProgressBar } from "@/components/brand/MotionPrimitives";

export const LandingPage: React.FC = () => {
  return (
    <div data-intensity="loud" className="relative z-[1] min-h-screen text-ink">
      <ScrollProgressBar />
      <Header />
      <main>
        <Hero />
        <MarqueeRibbons />
        <ProblemSection />
        <TransformationSection />
        <HowItWorks />
        <FourStates />
        <FeatureShowcase />
        <ProductPreview />
        <SampleProjects />
        <AskDemo />
        <Benefits />
        <TestimonialsPlaceholder />
        <Pricing />
        <FAQ />
        <ClosingCTA />
      </main>
      <Footer />
    </div>
  );
};
