## Create a new symptom guide

## Topic selection

Use the symptom topic specified in the user's prompt.
Follow all the instructions below when creating the guide.

Create a new article for Eile's **Guides for your symptoms** section.

### 1. Understand the requirements
- Read `SPEC.md` and GitHub issue #10: https://github.com/alvinliju/eile/issues/10
- Review the existing Blood Clots, Period Pain, Headaches, Fatigue, and Bloating guides.
- Follow the existing article structure, design, tone, and implementation patterns.
- Ensure the new guide satisfies the applicable acceptance criteria of issue #10.

### 2. Content requirements
- Explain the symptom and its possible causes.
- Explain how it may relate to the menstrual cycle, where supported by medical evidence.
- Clearly explain what can and cannot be inferred from logged symptoms.
- Explain what information the user should consider logging.
- Provide clear guidance on when to book a routine appointment, seek urgent care, or call emergency services, where medically appropriate.
- Avoid overlapping or confusing medical advice between these sections.
- Never assign a diagnosis, calculate disease risk, or make unsupported medical claims.
- Keep the article informative, concise, and accessible.

### 3. Medical sources
- Research the topic using reliable medical sources, such as NHS, ACOG, WHO, Mayo Clinic, or relevant government health institutions.
- Choose sources based on their relevance to the specific topic rather than repeatedly using the same sources.
- Verify all medical claims against the referenced sources.
- Include source links and available review dates.
- Mark clinical review as pending until an actual qualified professional has reviewed the article. Never fabricate review dates.

### 4. Writing style
Before writing, refer to:
https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing

- Write naturally, like a real person.
- Use straightforward, easy-to-understand language.
- Avoid robotic phrasing, generic introductions, unnecessary adjectives, repetitive sentence structures, excessive em dashes, and corporate jargon.
- Prioritize clarity over sounding impressive.
- Avoid unnecessary repetition and filler.
- Review the finished article for AI-style writing patterns.

### 5. Artwork
- Generate a unique, topic-specific illustration using the built-in image generator.
- Maintain Eile's existing watercolor illustration style.
- Never reuse an illustration from another article.
- Ensure the illustration accurately represents the topic and is medically appropriate.

### 6. Implementation
- Display the guide under **Guides for your symptoms** when the relevant symptom is logged for the selected day.
- Make it permanently accessible through **Health library → View all topics**.
- Perform symptom matching on-device.
- Handle missing, uncertain, and conflicting entries appropriately.
- Ensure logging works independently of guide availability.
- Reuse existing components and architecture.
- Do not modify unrelated features or introduce unnecessary dependencies.

### 7. Verification
- Run the build, type checks, and relevant tests.
- Add or update tests for guide visibility and symptom matching.
- Verify that no two articles share the same illustration.
- Review the completed work against SPEC.md and issue #10.
- Report what was implemented, which sources were used, test results, and any outstanding requirements.

Complete the implementation, not just the article draft.
