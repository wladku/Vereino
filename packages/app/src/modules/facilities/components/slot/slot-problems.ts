'use client'
// The field problems of a slot dialog body (#1331): the body reports the list of its failed save to the dialog, which
// shows it at the top and at the dialog's own fields; the list follows the typing and is cleared when the body goes
// (another kind chosen, the dialog closed).
import * as React from 'react'
import type { FieldProblem } from '@vereino/ui'
import type { SlotReport } from './slot-types'

export function useReportedProblems(report: SlotReport, problems: readonly FieldProblem[]): void {
  const key = JSON.stringify(problems)
  React.useEffect(() => {
    report.fieldProblems(JSON.parse(key) as FieldProblem[])
  }, [key, report])
  React.useEffect(
    () => () => {
      report.fieldProblems([])
    },
    [report],
  )
}
