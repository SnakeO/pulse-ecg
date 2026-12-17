// Reviews saved before chat was available remain readable without a migration.
export function messagesOf(record) {
  if (record.chat) return record.chat;
  if (!record.review) return [];
  return [{ ...record.review, role: "assistant", kind: "review" }];
}

export function appendMessage(record, message) {
  const { review, ...rest } = record;
  return {
    ...rest,
    chat: [...messagesOf(record), { at: Date.now(), ...message }],
  };
}

export function latestReview(messages) {
  return messages.findLast((m) => m.kind === "review");
}

// Each fresh analysis starts a new model context. Keep earlier messages visible
// in the transcript, but never forward a review of a different excerpt.
export function contextFor(messages) {
  const review = latestReview(messages);
  const recent = messages.slice(messages.lastIndexOf(review) + 1);
  return [review, ...recent.slice(-13)].map(({ role, text }) => ({
    role,
    content: text,
  }));
}
export function transcript(record) {
  return messagesOf(record)
    .map((m) => {
      const who = m.role === "user" ? "You" : m.provider + " · " + m.model;
      return [
        who + (m.at ? " · " + new Date(m.at).toLocaleString() : ""),
        m.text,
      ].join("\n");
    })
    .join("\n\n");
}
