import { type HttpProblem } from '../http/http-problem.js'
import { type Result } from 'super-result'

export interface PaperScriptSource {
  getScript(
    userId: number,
    scriptId: number,
  ): Promise<Result<{ readonly name: string; readonly source: string }, HttpProblem>>
}
