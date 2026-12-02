Ask a quick side question about an agent's session without interrupting it. Type `/btw <question>` in the agent's composer and the answer appears in a btw panel beside the chat. Nothing is added to the agent's conversation, and the agent keeps working.

## How it works

The plugin reads every user, assistant, and agent-to-agent message of the session, in full, and gives them, with your question, to a hidden side agent on the same provider and model. The side agent runs in the provider's plan or read-only mode when it has one, and is told to answer in text only. Follow-up questions go to the same side agent, so it remembers the earlier side questions, and each follow-up also carries what the main session said since the last one.

## Using it

- `/btw <question>` asks and opens the panel. `/btw` alone opens the panel.
- The panel has its own input for follow-ups. Questions asked while an answer is running are answered in order.
- The Model and Effort pickers above the input choose what answers the side questions of that agent. Both start as "Same as main chat" and follow the main chat when it changes. An inherited effort that the picked model does not offer falls back to that model's default.
- Clear removes the side questions of that agent and archives its side agent.
- "Open btw side questions" in the Command Center opens the panel.

## Limits

- The context is the whole conversation text of the session. Tool calls, file contents, and reasoning are not included. A session longer than about 600,000 characters loses its oldest messages, and the answer is marked "oldest context trimmed".
- A long session makes each first side question cost as many input tokens as the conversation is long. Follow-ups only send what is new.
- Each answer is a turn on the session's provider, with the model you picked, and uses that account's quota. The provider itself cannot be changed.
- The model and effort you pick are saved on the main agent as the metadata keys `btw.model` and `btw.effort`. Changing either starts a new side agent, which is sent the session again and no longer remembers earlier side questions.
- Side questions are kept in memory. They are lost when the plugin reloads or the daemon restarts.
- An answer that takes longer than four minutes is stopped.
