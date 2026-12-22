// One error shape across the API: RFC 7807 application/problem+json.
// Bodies never carry stack traces, internal paths, or secrets
// (12-api-architecture).

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
}

/** An error that maps directly onto an HTTP problem response. */
export class HttpProblem extends Error {
  readonly status: number;
  readonly title: string;

  constructor(status: number, title: string, detail: string) {
    super(detail);
    this.name = "HttpProblem";
    this.status = status;
    this.title = title;
  }

  toProblem(): ProblemDetails {
    return {
      type: "about:blank",
      title: this.title,
      status: this.status,
      detail: this.message,
    };
  }
}

export function problemFromUnknown(error: unknown): ProblemDetails {
  if (error instanceof HttpProblem) {
    return error.toProblem();
  }
  return {
    type: "about:blank",
    title: "Internal Server Error",
    status: 500,
    detail: "An unexpected error occurred.",
  };
}
