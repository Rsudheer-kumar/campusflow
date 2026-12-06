"use client";
import { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Box, Shield, Zap, Building2, Calendar, Users, Map, CheckCircle2 } from "lucide-react";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import dynamic from "next/dynamic";
import { SceneViewport } from "@/components/3d/scene-viewport";
import { ResourceCardsGrid } from "@/components/landing/resource-cards-grid";
import { Button, Text3DFlip } from "@/components/ui";
import { prewarmBackend } from "@/lib/api";

const LandingScene = dynamic(() => import("@/components/landing/landing-scene"), { ssr: false });

const fadeUp = {
    hidden: { opacity: 0, y: 24 },
    visible: (custom) => ({
        opacity: 1,
        y: 0,
        transition: { delay: custom * 0.1, duration: 0.5, ease: [0.16, 1, 0.3, 1] }
    })
};

const viewPortConfig = { once: true, amount: 0.15, margin: "0px" };
const viewPortReveal = { once: true, amount: 0.15, margin: "0px" };

const RESOURCE_FEATURES = [
  {
    icon: <Box className="h-5 w-5 text-text-primary" />,
    title: "Digital Twin 3D View",
    tag: "Spatial Intelligence",
    desc: "Navigate visually. See resource availability mapped directly to specific buildings and floors in real-time.",
    linkText: "Explore Campus Twin",
  },
  {
    icon: <Building2 className="h-5 w-5 text-text-primary" />,
    title: "Facility Management",
    tag: "Infrastructure",
    desc: "Manage everything from large lecture halls and sports complexes to individual workstations and specialized equipment.",
    linkText: "View Facilities",
  },
  {
    icon: <Zap className="h-5 w-5 text-text-primary" />,
    title: "Real-time Availability",
    tag: "Instant Sync",
    desc: "Prevent double-bookings effortlessly. Status updates instantly across the platform as soon as a reservation is made.",
    linkText: "Check Schedules",
  },
  {
    icon: <Calendar className="h-5 w-5 text-text-primary" />,
    title: "Smart Scheduling",
    tag: "Automated Routing",
    desc: "Automated conflict resolution and intelligent suggestions for alternative spaces tailored to your requirements.",
    linkText: "Book Timeslots",
  },
  {
    icon: <Users className="h-5 w-5 text-text-primary" />,
    title: "Role-based Access",
    tag: "Governance",
    desc: "Students, faculty, and HODs can find and reserve the resources available to their role.",
    linkText: "Manage Roles",
  },
  {
    icon: <Shield className="h-5 w-5 text-text-primary" />,
    title: "Enterprise Security",
    tag: "Data Privacy",
    desc: "Built with secure cloud infrastructure and protected authentication to safeguard institutional data and privacy.",
    linkText: "Review Security",
  },
];

export default function LandingPage() {
    useEffect(() => {
        prewarmBackend();
    }, []);

    return (
      <div className="min-h-screen bg-bg-primary text-text-primary selection:bg-btn-primary-bg selection:text-btn-primary-text overflow-x-hidden transition-colors duration-200">
        <LandingNavbar />

        <main>
          {/* ─── 1. HERO SECTION (Warm Alabaster Light / Warm Obsidian Dark) ─── */}
          <section id="hero" className="relative h-[100dvh] w-full flex items-center justify-center overflow-hidden bg-bg-primary text-text-primary transition-colors duration-200">
            {/* 3D Background synchronized with active theme */}
            <div className="absolute inset-0 z-0 bg-bg-primary transition-colors duration-200">
              <SceneViewport><LandingScene /></SceneViewport>
            </div>

            {/* Adaptive Theme Vignette: blends seamlessly into --bg-primary so hero typography stays razor-sharp */}
            <div className="hero-vignette absolute inset-y-0 left-0 w-full md:w-[62%] lg:w-[54%] z-[2] pointer-events-none" />

            {/* Hero Content Overlay */}
            <div className="relative z-10 w-full max-w-7xl mx-auto px-4 md:px-6 flex flex-col md:flex-row items-center h-full pt-16 pointer-events-none">
              <div className="w-full md:w-3/5 lg:w-[48%] flex flex-col items-start text-left mt-10 md:mt-0 pointer-events-auto">
                
                {/* Warm Editorial Status Pill */}
                <motion.div custom={1} initial="hidden" animate="visible" variants={fadeUp} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-bg-surface/90 border border-border-subtle mb-6 shadow-sm backdrop-blur-md">
                  <span className="h-2 w-2 rounded-full bg-text-primary animate-pulse" />
                  <span className="text-xs md:text-sm font-mono tracking-wider text-text-secondary uppercase">Unified Campus Platform</span>
                </motion.div>

                {/* Main Heading with 3D Flip Typography */}
                <motion.div custom={2} initial="hidden" animate="visible" variants={fadeUp} className="w-full">
                  <Text3DFlip
                    as="h1"
                    className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight mb-6 leading-[1.08] text-text-primary"
                    textClassName="text-text-primary"
                    flipTextClassName="text-text-secondary"
                    rotateDirection="top"
                    staggerDuration={0.03}
                    staggerFrom="first"
                    transition={{ type: "spring", damping: 25, stiffness: 160 }}
                  >
                    Campus resource <br className="hidden md:block"/>
                    management,<br className="hidden md:block"/>
                    reimagined.
                  </Text3DFlip>
                </motion.div>

                {/* High-Contrast Readable Subtitle */}
                <motion.p custom={3} initial="hidden" animate="visible" variants={fadeUp} className="text-base sm:text-lg md:text-xl text-text-secondary font-normal max-w-xl mb-10 leading-relaxed">
                  Navigate your university through an interactive digital twin. Book laboratories, seminar halls, and equipment from one intelligent, unified interface.
                </motion.p>

                {/* CTA Buttons: Exact warm editorial primary & ghost surfaces */}
                <motion.div custom={4} initial="hidden" animate="visible" variants={fadeUp} className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto pointer-events-auto">
                  <Link href="/signin?tab=register" className="w-full sm:w-auto">
                    <button className="group h-12 px-8 text-sm font-semibold tracking-wide bg-btn-primary-bg text-btn-primary-text border border-btn-primary-bg rounded-md hover:bg-transparent hover:text-text-primary hover:border-border-ghost transition-all duration-200 flex items-center justify-center gap-2 w-full sm:w-auto cursor-pointer shadow-sm active:scale-[0.98]">
                      Explore Campus
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1"/>
                    </button>
                  </Link>
                  <Link href="#how-it-works" className="w-full sm:w-auto">
                    <button className="h-12 px-8 text-sm font-semibold tracking-wide bg-transparent text-text-primary border border-border-ghost rounded-md hover:bg-btn-primary-bg hover:text-btn-primary-text hover:border-btn-primary-bg transition-all duration-200 flex items-center justify-center gap-2 w-full sm:w-auto cursor-pointer active:scale-[0.98]">
                      See How It Works
                    </button>
                  </Link>
                </motion.div>
              </div>

              {/* Spatial 3D breathing space */}
              <div className="hidden md:block w-full md:w-2/5 lg:w-1/2"></div>
            </div>

            {/* Bottom Section Divider */}
            <div className="hero-bottom-fade absolute bottom-0 inset-x-0 h-16 z-[2] pointer-events-none" />
          </section>

          {/* ─── 2. FEATURES SECTION (Primary Background + Elevated Bento Carousel Cards) ─── */}
          <section id="features" className="relative z-20 bg-bg-primary text-text-primary border-t border-border-subtle py-8 transition-colors duration-200">
            <ResourceCardsGrid
              meta="01 / Unified Platform"
              title="Unified platform for all resources"
              subtitle="Replace fragmented systems with one intuitive, modern ecosystem designed to optimize space and equipment utilization."
              items={RESOURCE_FEATURES}
            />
          </section>

          {/* ─── 3. HOW IT WORKS SECTION (Warm Linen / Warm Umber Surface Contrast) ─── */}
          <section id="how-it-works" className="py-24 relative z-20 bg-bg-surface text-text-primary border-y border-border-subtle transition-colors duration-200">
            <div className="container mx-auto px-4 md:px-6">
              <motion.div initial="hidden" whileInView="visible" viewport={viewPortReveal} custom={1} variants={fadeUp} className="text-center mb-20 max-w-2xl mx-auto">
                <span className="text-xs font-mono font-semibold tracking-widest text-text-secondary uppercase mb-3 block">02 / Architecture</span>
                <h2 className="text-3xl md:text-5xl font-extrabold mb-4 tracking-tight text-text-primary leading-[1.12]">How it works</h2>
                <p className="text-base md:text-lg text-text-secondary leading-relaxed">
                  Secure a facility or vital equipment block in three intuitive steps.
                </p>
              </motion.div>

              <div className="relative flex flex-col md:flex-row items-start justify-between gap-12 max-w-5xl mx-auto">
                {/* Warm Editorial Connecting Line */}
                <div className="hidden md:block absolute top-[44px] left-[15%] right-[15%] h-[1px] bg-border-subtle z-0">
                  <motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={viewPortReveal} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }} className="h-full bg-text-primary origin-left"/>
                </div>

                {[
                  {
                    icon: <Map className="h-5 w-5 text-text-primary"/>,
                    num: "01",
                    title: "Find Space",
                    desc: "Use the map or advanced search to pinpoint the facility that meets your specific technical or capacity needs."
                  },
                  {
                    icon: <Calendar className="h-5 w-5 text-text-primary"/>,
                    num: "02",
                    title: "Select Time",
                    desc: "Check real-time availability, select a timeslot, and submit any necessary departmental approval requests."
                  },
                  {
                    icon: <CheckCircle2 className="h-5 w-5 text-text-primary"/>,
                    num: "03",
                    title: "Confirm & Use",
                    desc: "Receive instant confirmation and digital access keys to proceed seamlessly into your booked environment."
                  }
                ].map((item, i) => (
                  <motion.div key={i} initial="hidden" whileInView="visible" viewport={viewPortConfig} custom={i + 2} variants={fadeUp} className="flex-1 flex flex-col items-center text-center relative z-10 w-full">
                    <div className="h-20 w-20 rounded-xl bg-bg-primary border border-border-subtle flex flex-col items-center justify-center mb-6 shadow-sm group hover:border-text-primary transition-colors duration-200">
                      <span className="text-[10px] font-mono text-text-secondary mb-1">{item.num}</span>
                      {item.icon}
                    </div>
                    <h3 className="text-lg font-bold mb-2 tracking-tight text-text-primary">{item.title}</h3>
                    <p className="text-sm text-text-secondary leading-relaxed max-w-[280px]">{item.desc}</p>
                  </motion.div>
                ))}
              </div>
            </div>
          </section>

          {/* ─── 4. CTA SECTION (Warm Alabaster / Warm Obsidian) ─── */}
          <section id="get-started" className="py-28 relative z-20 bg-bg-primary text-text-primary border-b border-border-subtle transition-colors duration-200">
            <div className="container mx-auto px-4 md:px-6 text-center relative z-10 max-w-3xl">
              <motion.div initial="hidden" whileInView="visible" viewport={viewPortReveal} custom={1} variants={fadeUp}>
                <span className="text-xs font-mono font-semibold tracking-widest text-text-secondary uppercase mb-3 block">03 / Get Started</span>
                <h2 className="text-3xl md:text-5xl font-extrabold mb-4 tracking-tight text-text-primary leading-[1.12]">
                  Ready to streamline your campus?
                </h2>
                <p className="text-base md:text-lg text-text-secondary max-w-2xl mx-auto mb-10 leading-relaxed">
                  Deploy a scalable space management system designed to prevent conflicts, maximize utilization, and provide visibility across all university facilities.
                </p>
                <Link href="/signin?tab=register">
                  <Button size="lg" variant="primary" className="h-12 px-8 text-sm font-semibold tracking-wide shadow-sm group">
                    Enter Campus Digital Twin
                    <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1"/>
                  </Button>
                </Link>
              </motion.div>
            </div>
          </section>
        </main>

        {/* ─── 5. FOOTER (Warm Linen / Warm Umber Surface) ─── */}
        <footer className="bg-bg-surface text-text-secondary py-12 border-t border-border-subtle relative z-20 transition-colors duration-200">
          <div className="container mx-auto px-4 md:px-6 flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="h-6 w-6 rounded bg-btn-primary-bg text-btn-primary-text flex items-center justify-center font-bold text-xs">
                CF
              </div>
              <span className="font-semibold text-text-primary tracking-tight text-sm">CampusFlow</span>
            </div>

            <p className="text-xs text-text-secondary">
              &copy; {new Date().getFullYear()} CampusFlow Academic Platform. All rights reserved.
            </p>

            <div className="flex gap-6 text-xs font-medium text-text-secondary">
              <Link href="#" className="hover:text-text-primary transition-colors">Privacy</Link>
              <Link href="#" className="hover:text-text-primary transition-colors">Terms</Link>
              <Link href="#" className="hover:text-text-primary transition-colors">Security</Link>
              <Link href="#" className="hover:text-text-primary transition-colors">Support</Link>
            </div>
          </div>
        </footer>
      </div>
    );
}
