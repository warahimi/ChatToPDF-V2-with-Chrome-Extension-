export const sample = {
  title: 'How REST APIs Work',
  sample: true,
  messages: [
    { role: 'user', text: 'Can you explain how a REST API works with a diagram and a JavaScript example?' },
    {
      role: 'assistant',
      text: `A **REST API** lets applications communicate over HTTP. A client sends a request to a server, and the server returns a response, usually in JSON.

### Request flow

\`\`\`mermaid
flowchart LR
  A(Client) -->|GET /api/users| B(REST API)
  B -->|Query| C[(Database)]
  classDef client fill:#edf3ff,stroke:#7e9fe4,color:#234b94,stroke-width:1.5px
  classDef server fill:#e2f7f0,stroke:#49ae94,color:#086850,stroke-width:1.5px
  classDef database fill:#f4efff,stroke:#a28ada,color:#604091,stroke-width:1.5px
  class A client
  class B server
  class C database
\`\`\`

### JavaScript example

\`\`\`javascript
async function getUsers() {
  const response = await fetch('/api/users');
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

const users = await getUsers();
console.log(users);
\`\`\`

The \`fetch()\` call sends a GET request. Once the server responds, \`response.json()\` turns the JSON into JavaScript objects.`,
    },
    { role: 'user', text: 'Which HTTP methods should I use to create, read, update, and delete a user?' },
    {
      role: 'assistant',
      text: `Use a collection URL for creating or listing users, and a URL with the user ID for actions on a single record.

### Common HTTP methods

| Action | Method | Example endpoint |
| --- | --- | --- |
| Create a user | **POST** | \`/api/users\` |
| List users | **GET** | \`/api/users\` |
| Read one user | **GET** | \`/api/users/42\` |
| Replace a user | **PUT** | \`/api/users/42\` |
| Change one field | **PATCH** | \`/api/users/42\` |
| Delete a user | **DELETE** | \`/api/users/42\` |

### Example response

A successful request to \`GET /api/users/42\` might return this record.

\`\`\`json
{
  "id": 42,
  "name": "Alex Morgan",
  "role": "editor"
}
\`\`\`

> Check the status code before parsing the body. A successful DELETE may return **204 No Content**, which has no JSON body.`,
    },
  ],
}
