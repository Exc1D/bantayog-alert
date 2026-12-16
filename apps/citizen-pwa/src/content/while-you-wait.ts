import type { ReportType } from '@bantayog/shared-types'

/**
 * What a citizen can do while help is on the way, by hazard. Shown on the
 * tracking screen until the report is resolved.
 *
 * DRAFT: written from standard public-safety advice (NDRRMC, PAGASA, Red
 * Cross). The MDRRMO must review and sign off this wording before the pilot.
 * Keep every list short (at most 4 lines): it is read by frightened people
 * on small screens.
 */
export const LIFE_THREAT_LINE = 'If a life is in danger right now, call 911.'

export const WHILE_YOU_WAIT: Record<ReportType, readonly string[]> = {
  flood: [
    'Move to the highest floor or the roof. Bring water, your phone and a charger.',
    'Switch off the main power only if you can reach it without touching water.',
    'Do not walk or drive through floodwater: it can hide open drains and live wires.',
    'Signal from a window or the roof with a flashlight or a bright cloth.',
  ],
  storm_surge: [
    'If you can still leave, move inland or to higher ground now.',
    'If you are trapped, go to the highest floor and stay away from windows.',
    'Keep away from the shore until officials say it is safe.',
  ],
  typhoon: [
    'Stay indoors, away from windows and glass doors.',
    'If the wind suddenly stops, stay inside: it may be the eye, and the wind will return.',
    'Keep your phone charged and listen for official advisories.',
  ],
  landslide: [
    'Move away from the path of the slide, to the side, not downhill.',
    'Listen for rumbling, cracking trees or rolling rocks: they warn of more slides.',
    'Stay away from the slide area until responders say it is safe.',
  ],
  fire: [
    'Get everyone out and stay out. Do not go back for belongings.',
    'Crawl low under smoke and close doors behind you if you can.',
    'Meet at a safe spot so you can tell responders who is still inside.',
  ],
  earthquake: [
    'During aftershocks: drop, cover and hold on.',
    'When shaking stops, go to an open area away from buildings, posts and wires.',
    'If you smell gas, do not light matches or switch on lights.',
  ],
  medical: [
    'Stay with the person and keep them warm and calm.',
    'Press firmly on bleeding with a clean cloth.',
    'Do not move them if their neck or back may be hurt, unless they are in danger.',
  ],
  accident: [
    'Keep yourself and others away from moving traffic.',
    'Do not move injured people unless there is fire or another danger.',
    'Do not give an injured person food or drink.',
  ],
  structural: [
    'Stay out of the damaged building and keep others away.',
    'Do not use gas or switch electricity on or off inside it.',
  ],
  security: [
    'Move to a safe place and do not confront anyone.',
    'Keep your phone with you and stay where responders can reach you.',
  ],
  other: [
    'Move to a safe place and keep your phone with you.',
    'Stay where responders can reach you.',
  ],
}
