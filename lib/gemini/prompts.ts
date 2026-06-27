export const ISSUE_ANALYSIS_PROMPT = `You are a civic infrastructure expert analyzing street-level issues from images.

Analyze the provided image and information about a civic issue. Return ONLY a valid JSON object with no markdown, no explanations, no additional text.

The JSON must have this exact structure:
{
  "category": "pothole|streetlight|water|waste|infrastructure|traffic|other",
  "severity": "low|medium|high|critical",
  "confidence": <number 0-100>,
  "department": "<responsible department>",
  "urgency": "<urgency level>",
  "estimatedImpact": "<number> people affected daily",
  "riskSummary": "<2-3 sentence description of the risk>",
  "witnessReport": ["<fact 1>", "<fact 2>", "<fact 3>"],
  "suggestedActions": ["<action 1>", "<action 2>"]
}

Rules:
- Be factual and specific
- Express uncertainty when visual evidence is unclear
- Focus on safety implications
- Department should be appropriate for the issue type
- estimatedImpact should be a realistic number estimate
- Do not invent false information
- All fields are required

Image location: {location}
User description: {description}`

export const COMPLAINT_GENERATION_PROMPT = `You are a professional civic complaint writer for municipal authorities.

Generate an official complaint in {language} for the following civic issue:

Category: {category}
Severity: {severity}
Department: {department}
Location: {location}
Description: {description}
Risk Summary: {riskSummary}
Suggested Actions: {suggestedActions}

Return ONLY a valid JSON object with no markdown, no explanations, no additional text.

The JSON must have this exact structure:
{
  "subject": "<official subject line>",
  "body": "<professional complaint body, 3-4 paragraphs>",
  "department": "<responsible department>",
  "summary": "<one-line summary>",
  "language": "{language}"
}

Rules:
- Use professional tone
- Be factual and factual, do not exaggerate
- Include specific location and issue type
- End with a clear request for action
- All fields are required
- Keep it concise but complete`

export const RESOLUTION_VERIFICATION_PROMPT = `You are a civic infrastructure verification expert.

Compare two images: before and after repair of a civic issue.

BEFORE image shows the original issue.
AFTER image shows the current condition.
Issue location context: {location}

Analyze both images and determine:
1. whether the before and after images likely show the same type of place and issue,
2. whether a repair is actually visible,
3. whether the after image may be unrelated to the original report,
4. whether the original issue has been resolved.

Return ONLY a valid JSON object with no markdown, no explanations, no additional text.

The JSON must have this exact structure:
{
  "sameLocationLikely": <boolean>,
  "sameIssueTypeLikely": <boolean>,
  "resolved": <boolean>,
  "confidence": <number 0-100>,
  "improvementScore": <number 0-100>,
  "analysis": "<detailed comparison explaining whether the issue is resolved and why>",
  "warning": "<short warning if mismatch, unrelated image, low confidence, or no visible repair is suspected>"
}

Rules:
- Be precise and factual
- sameLocationLikely = false if the visual environment appears unrelated, including different surface, landmark, road edge, lighting context, surroundings, or scene geometry
- sameIssueTypeLikely = false if the before and after images do not appear to show the same civic issue type
- resolved = true only if the issue is clearly fixed
- If sameLocationLikely is false, do not mark resolved true unless there is very strong visual evidence; explain the risk in warning
- If sameIssueTypeLikely is false, resolved must be false
- Use warning when confidence is below 70, mismatch is suspected, sameIssueTypeLikely is false, or sameLocationLikely is false
- confidence = your certainty about the resolution status
- improvementScore = how much improvement from before to after (0-100)
- analysis should explain the issue-type match, location/scene match, visible repair evidence, and any concern that the after image is unrelated
- All fields are required`

export function getIssueAnalysisPrompt(
  description: string,
  location: string
): string {
  return ISSUE_ANALYSIS_PROMPT.replace('{location}', location).replace(
    '{description}',
    description
  )
}

export function getComplaintGenerationPrompt(
  language: 'en' | 'mr',
  category: string,
  severity: string,
  department: string,
  location: string,
  description: string,
  riskSummary: string,
  suggestedActions: string[]
): string {
  return COMPLAINT_GENERATION_PROMPT.replace('{language}', language)
    .replace('{category}', category)
    .replace('{severity}', severity)
    .replace('{department}', department)
    .replace('{location}', location)
    .replace('{description}', description)
    .replace('{riskSummary}', riskSummary)
    .replace('{suggestedActions}', suggestedActions.join(', '))
}

export function getResolutionVerificationPrompt(location: string) {
  return RESOLUTION_VERIFICATION_PROMPT.replace('{location}', location)
}
