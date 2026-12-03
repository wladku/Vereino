import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import SzspDictionarySection from './widget.client'

/**
 * The club settings' "SZSP event types" section (SZSP copy view spec phase 2; owner decision on #1021, 2026-12-02) on
 * the spot `club_core:settings:after-form` that the club settings page renders, below its "PZPN certification" group:
 * the club administrator keeps the club's SZSP type and subtype dictionary. Shown only while the club holds a PZPN
 * certification level.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.szsp-dictionary',
    title: 'SZSP event types in the club settings',
    description: "Edits the club's PZPN SZSP event type and subtype dictionary.",
    features: ['club_core.manage', 'activities.manage'],
    priority: 110,
    enabled: true,
  },
  Widget: SzspDictionarySection,
}

export default widget
