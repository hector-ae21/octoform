/**
 * A `node --test` reporter that writes the coverage summary of a run as JSON and
 * nothing else.
 *
 * @param events - The events of the test run.
 */
export default async function* coverageReporter(events) {
  for await (const event of events) {
    if (event.type === 'test:coverage') yield JSON.stringify(event.data.summary);
  }
}
