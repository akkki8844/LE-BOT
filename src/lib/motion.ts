import { Transition, Variants } from 'framer-motion'

/** Calibrated spring used across LE Bot — precise, critically damped, zero wobble. */
export const SPRING: Transition = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }
export const SPRING_SOFT: Transition = { type: 'spring', stiffness: 300, damping: 34, mass: 0.9 }
export const SPRING_SNAPPY: Transition = { type: 'spring', stiffness: 520, damping: 36, mass: 0.7 }

export const fadeSlide: Variants = {
  hidden: { opacity: 0, y: 8, filter: 'blur(6px)' },
  visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: SPRING },
  exit: { opacity: 0, y: -6, filter: 'blur(4px)', transition: { ...SPRING, stiffness: 500 } }
}

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: SPRING },
  exit: { opacity: 0, scale: 0.97, transition: { ...SPRING, stiffness: 500 } }
}

export const stagger = (delay = 0.04): Variants => ({
  visible: { transition: { staggerChildren: delay } }
})