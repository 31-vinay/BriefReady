import os
import sqlite3
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

_test_database = tempfile.TemporaryDirectory()
_database_path = Path(_test_database.name) / 'auth-test.db'
os.environ['BRIEFREADY_DB_PATH'] = str(_database_path)
os.environ['DEVELOPER_EMAIL'] = 'developer@example.com'
os.environ['DEVELOPER_PASSWORD'] = 'developer-test-password'

connection = sqlite3.connect(_database_path)
try:
    with connection:
        connection.execute('''
            CREATE TABLE users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                role TEXT NOT NULL CHECK (role IN ('client', 'developer')),
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')
        connection.execute('''
            CREATE TABLE submissions (
                id TEXT PRIMARY KEY,
                client_name TEXT NOT NULL,
                prompt TEXT NOT NULL,
                status TEXT NOT NULL,
                analysis TEXT,
                brief TEXT,
                developer_notes TEXT NOT NULL,
                clarification_questions TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')
        connection.execute('''
            INSERT INTO submissions
            (id, client_name, prompt, status, developer_notes, clarification_questions, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', ('legacy-submission', 'Prior client', 'Existing pre-auth submission', 'submitted', '[]', '[]', '2025-01-01', '2025-01-01'))
finally:
    connection.close()

from main import app, hash_password, verify_password


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def create_client_account(self):
        email = f'{uuid.uuid4().hex}@example.com'
        response = self.client.post('/api/auth/register', json={
            'email': email,
            'name': 'Client Tester',
            'password': 'client-test-password',
        })
        self.assertEqual(response.status_code, 201)
        return email, response.json()['token']

    def developer_headers(self):
        response = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        self.assertEqual(response.status_code, 200)
        return {'Authorization': f"Bearer {response.json()['token']}"}

    def test_passwords_are_salted_and_verified(self):
        first_hash = hash_password('client-test-password')
        second_hash = hash_password('client-test-password')
        self.assertNotEqual(first_hash, second_hash)
        self.assertTrue(verify_password('client-test-password', first_hash))
        self.assertFalse(verify_password('wrong-password', first_hash))

    def test_client_registration_login_and_submission_ownership(self):
        email, token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {token}'}

        submission_response = self.client.post(
            '/api/submissions',
            headers=client_headers,
            json={'prompt': 'A project idea with enough detail to submit.'},
        )
        self.assertEqual(submission_response.status_code, 200)

        own_submissions = self.client.get('/api/submissions', headers=client_headers)
        self.assertEqual(len(own_submissions.json()), 1)
        self.assertEqual(own_submissions.json()[0]['client_name'], 'Client Tester')

        _, second_token = self.create_client_account()
        other_submissions = self.client.get(
            '/api/submissions',
            headers={'Authorization': f'Bearer {second_token}'},
        )
        self.assertEqual(other_submissions.json(), [])

        denied_update = self.client.patch(
            f"/api/submissions/{submission_response.json()['id']}",
            headers=client_headers,
            json={'status': 'ready'},
        )
        self.assertEqual(denied_update.status_code, 403)

        login_response = self.client.post('/api/auth/login', json={
            'email': email,
            'password': 'client-test-password',
            'workspace': 'client',
        })
        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(login_response.json()['user']['role'], 'client')
        self.assertEqual(login_response.json()['user']['name'], 'Client Tester')
        self.assertEqual(self.client.get('/api/auth/me', headers=client_headers).json()['name'], 'Client Tester')

        logout_response = self.client.post('/api/auth/logout', headers=client_headers)
        self.assertEqual(logout_response.status_code, 204)
        self.assertEqual(self.client.get('/api/auth/me', headers=client_headers).status_code, 401)

    def test_client_can_answer_developer_questions_on_their_submission(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post(
            '/api/submissions',
            headers=client_headers,
            json={'prompt': 'A project idea with enough detail to submit.'},
        ).json()

        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}
        questions = ['Which pages do you need?', 'Do you have brand colours?']
        self.client.patch(
            f"/api/submissions/{submission['id']}",
            headers=developer_headers,
            json={'clarification_questions': questions},
        )

        answers = [
            {'question': questions[0], 'answer': 'Home, products, and contact.'},
            {'question': questions[1], 'answer': 'Yes, I will provide them.'},
        ]
        response = self.client.patch(
            f"/api/submissions/{submission['id']}/answers",
            headers=client_headers,
            json={'answers': answers},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['client_answers'], answers)

        other_client_token = self.create_client_account()[1]
        unauthorized = self.client.patch(
            f"/api/submissions/{submission['id']}/answers",
            headers={'Authorization': f'Bearer {other_client_token}'},
            json={'answers': answers},
        )
        self.assertEqual(unauthorized.status_code, 404)

        developer_view = self.client.get('/api/submissions', headers=developer_headers)
        saved = next(item for item in developer_view.json() if item['id'] == submission['id'])
        self.assertEqual(saved['client_answers'], answers)

    def test_answer_can_be_proposed_and_only_applied_after_developer_acceptance(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post('/api/submissions', headers=client_headers, json={
            'prompt': 'Build a website with a booking form and launch on a clear schedule.',
        }).json()
        developer_headers = self.developer_headers()
        question = 'When should the project launch?'
        self.client.patch(f"/api/submissions/{submission['id']}", headers=developer_headers, json={
            'analysis': {'brief': {'deadline': 'To be confirmed'}},
            'brief': {'deadline': 'To be confirmed'},
            'clarification_questions': [question],
        })
        answer = {'question': question, 'answer': 'We need to launch in eight weeks.'}
        self.assertEqual(self.client.patch(
            f"/api/submissions/{submission['id']}/answers",
            headers=client_headers,
            json={'answers': [answer]},
        ).status_code, 200)

        proposal = self.client.post(
            f"/api/submissions/{submission['id']}/proposed-changes",
            headers=developer_headers,
            json={
                'question': question,
                'field': 'deadline',
                'proposed_value': 'Eight weeks',
            },
        )
        self.assertEqual(proposal.status_code, 201)
        change = proposal.json()['proposed_changes'][0]
        self.assertEqual(change['source_answer'], answer['answer'])
        self.assertEqual(change['status'], 'pending')
        self.assertEqual(proposal.json()['brief']['deadline'], 'To be confirmed')

        client_cannot_create = self.client.post(
            f"/api/submissions/{submission['id']}/proposed-changes",
            headers=client_headers,
            json={'question': question, 'field': 'deadline', 'proposed_value': 'Immediate'},
        )
        self.assertEqual(client_cannot_create.status_code, 403)
        client_cannot_review = self.client.patch(
            f"/api/submissions/{submission['id']}/proposed-changes/{change['id']}",
            headers=client_headers,
            json={'decision': 'accepted'},
        )
        self.assertEqual(client_cannot_review.status_code, 403)
        stale_question = self.client.post(
            f"/api/submissions/{submission['id']}/proposed-changes",
            headers=developer_headers,
            json={'question': 'A question not asked', 'field': 'deadline', 'proposed_value': 'Immediate'},
        )
        self.assertEqual(stale_question.status_code, 409)

        approved = self.client.patch(
            f"/api/submissions/{submission['id']}/proposed-changes/{change['id']}",
            headers=developer_headers,
            json={'decision': 'accepted'},
        )
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(approved.json()['brief']['deadline'], 'Eight weeks')
        self.assertEqual(approved.json()['proposed_changes'][0]['status'], 'accepted')

        duplicate_review = self.client.patch(
            f"/api/submissions/{submission['id']}/proposed-changes/{change['id']}",
            headers=developer_headers,
            json={'decision': 'rejected'},
        )
        self.assertEqual(duplicate_review.status_code, 409)

    def test_rejected_proposal_does_not_change_brief_and_edited_proposal_can_update_list(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post('/api/submissions', headers=client_headers, json={
            'prompt': 'Build an online store with a product catalogue and checkout.',
        }).json()
        developer_headers = self.developer_headers()
        question = 'Which store features are essential?'
        self.client.patch(f"/api/submissions/{submission['id']}", headers=developer_headers, json={
            'brief': {'features': ['Product catalogue']},
            'clarification_questions': [question],
        })
        self.client.patch(f"/api/submissions/{submission['id']}/answers", headers=client_headers, json={
            'answers': [{'question': question, 'answer': 'Product filters'}],
        })
        proposal = self.client.post(
            f"/api/submissions/{submission['id']}/proposed-changes",
            headers=developer_headers,
            json={'question': question, 'field': 'features', 'proposed_value': 'Product filters'},
        ).json()['proposed_changes'][0]
        rejected = self.client.patch(
            f"/api/submissions/{submission['id']}/proposed-changes/{proposal['id']}",
            headers=developer_headers,
            json={'decision': 'rejected'},
        )
        self.assertEqual(rejected.json()['brief']['features'], ['Product catalogue'])

        second = self.client.post(
            f"/api/submissions/{submission['id']}/proposed-changes",
            headers=developer_headers,
            json={'question': question, 'field': 'features', 'proposed_value': 'Product filters'},
        ).json()['proposed_changes'][1]
        edited = self.client.patch(
            f"/api/submissions/{submission['id']}/proposed-changes/{second['id']}",
            headers=developer_headers,
            json={'decision': 'edited', 'edited_value': 'Filters by price and category'},
        )
        self.assertEqual(edited.json()['brief']['features'], [
            'Product catalogue',
            'Filters by price and category',
        ])
        self.assertEqual(edited.json()['proposed_changes'][1]['status'], 'edited')

    def test_suggestion_comments_are_threaded_and_scoped_to_submission(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post('/api/submissions', headers=client_headers, json={
            'prompt': 'Build a website with enough details for a project discussion.',
        }).json()
        developer_headers = self.developer_headers()
        suggestion = 'Add a booking form'
        self.client.patch(f"/api/submissions/{submission['id']}", headers=developer_headers, json={
            'developer_notes': [suggestion],
        })
        root = self.client.post(
            f"/api/submissions/{submission['id']}/suggestion-comments",
            headers=developer_headers,
            json={'suggestion': suggestion, 'message': 'Should the form collect phone numbers?'},
        )
        self.assertEqual(root.status_code, 201)
        parent_id = root.json()['suggestion_comments'][0]['id']
        reply = self.client.post(
            f"/api/submissions/{submission['id']}/suggestion-comments",
            headers=client_headers,
            json={
                'suggestion': suggestion,
                'message': 'Yes, please collect a phone number.',
                'reply_to': parent_id,
            },
        )
        self.assertEqual(reply.status_code, 201)
        comments = reply.json()['suggestion_comments']
        self.assertEqual(len(comments), 2)
        self.assertEqual(comments[1]['parent_id'], parent_id)
        self.assertEqual(comments[1]['role'], 'client')

        invalid_parent = self.client.post(
            f"/api/submissions/{submission['id']}/suggestion-comments",
            headers=client_headers,
            json={'suggestion': suggestion, 'message': 'Invalid reply', 'reply_to': 'missing-comment'},
        )
        self.assertEqual(invalid_parent.status_code, 404)

    def test_client_can_approve_and_reopen_owned_ticket(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post(
            '/api/submissions',
            headers=client_headers,
            json={'prompt': 'A project idea with enough detail to submit.'},
        ).json()
        early_approval = self.client.patch(
            f"/api/submissions/{submission['id']}/client-status",
            headers=client_headers,
            json={'status': 'approved'},
        )
        self.assertEqual(early_approval.status_code, 409)

        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}
        analyzed = self.client.patch(
            f"/api/submissions/{submission['id']}",
            headers=developer_headers,
            json={'analysis': {'summary': 'Response ready'}, 'status': 'analysed'},
        )
        self.assertEqual(analyzed.status_code, 200)

        approved = self.client.patch(
            f"/api/submissions/{submission['id']}/client-status",
            headers=client_headers,
            json={'status': 'approved'},
        )
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(approved.json()['status'], 'approved')

        closed = self.client.patch(
            f"/api/submissions/{submission['id']}",
            headers=developer_headers,
            json={'status': 'closed'},
        )
        self.assertEqual(closed.status_code, 200)
        reopened = self.client.patch(
            f"/api/submissions/{submission['id']}/client-status",
            headers=client_headers,
            json={'status': 'reopened'},
        )
        self.assertEqual(reopened.status_code, 200)
        self.assertEqual(reopened.json()['status'], 'reopened')

    def test_client_ticket_actions_enforce_role_and_ownership(self):
        _, owner_token = self.create_client_account()
        submission = self.client.post(
            '/api/submissions',
            headers={'Authorization': f'Bearer {owner_token}'},
            json={'prompt': 'A project idea with enough detail to submit.'},
        ).json()
        other_client_token = self.create_client_account()[1]
        denied = self.client.patch(
            f"/api/submissions/{submission['id']}/client-status",
            headers={'Authorization': f'Bearer {other_client_token}'},
            json={'status': 'reopened'},
        )
        self.assertEqual(denied.status_code, 404)

        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}
        forbidden = self.client.patch(
            f"/api/submissions/{submission['id']}/client-status",
            headers=developer_headers,
            json={'status': 'reopened'},
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_client_can_review_shared_prototype_and_send_feedback(self):
        _, client_token = self.create_client_account()
        client_headers = {'Authorization': f'Bearer {client_token}'}
        submission = self.client.post(
            '/api/submissions',
            headers=client_headers,
            json={'prompt': 'A project idea with enough detail to submit.'},
        ).json()
        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}

        prototype = {'generated': True, 'changes': [{'id': 'change-1', 'text': 'Add a gallery section'}]}
        saved_prototype = self.client.patch(
            f"/api/submissions/{submission['id']}",
            headers=developer_headers,
            json={'prototype': prototype},
        )
        self.assertEqual(saved_prototype.status_code, 200)
        self.assertEqual(saved_prototype.json()['prototype'], prototype)

        feedback_response = self.client.post(
            f"/api/submissions/{submission['id']}/prototype-feedback",
            headers=client_headers,
            json={'message': 'Please move the gallery below the introduction.'},
        )
        self.assertEqual(feedback_response.status_code, 200)
        feedback = feedback_response.json()['prototype_feedback']
        self.assertEqual(feedback[0]['message'], 'Please move the gallery below the introduction.')
        self.assertEqual(feedback[0]['author'], 'Client Tester')

        other_client_token = self.create_client_account()[1]
        unauthorized = self.client.post(
            f"/api/submissions/{submission['id']}/prototype-feedback",
            headers={'Authorization': f'Bearer {other_client_token}'},
            json={'message': 'Unauthorized feedback'},
        )
        self.assertEqual(unauthorized.status_code, 404)

        developer_view = self.client.get('/api/submissions', headers=developer_headers)
        saved = next(item for item in developer_view.json() if item['id'] == submission['id'])
        self.assertEqual(saved['prototype_feedback'], feedback)

    def test_legacy_submissions_are_preserved_for_developer_only(self):
        _, client_token = self.create_client_account()
        client_submissions = self.client.get(
            '/api/submissions',
            headers={'Authorization': f'Bearer {client_token}'},
        )
        self.assertEqual(client_submissions.json(), [])

        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}
        developer_submissions = self.client.get('/api/submissions', headers=developer_headers)
        self.assertIn('Existing pre-auth submission', [item['prompt'] for item in developer_submissions.json()])

    def test_developer_is_provisioned_only_from_server_configuration(self):
        client_registration = self.client.post('/api/auth/register', json={
            'email': 'untrusted@example.com',
            'name': 'Untrusted User',
            'password': 'client-test-password',
            'role': 'developer',
        })
        self.assertEqual(client_registration.status_code, 201)
        untrusted_headers = {'Authorization': f"Bearer {client_registration.json()['token']}"}

        forbidden_developer_login = self.client.post('/api/auth/login', json={
            'email': 'untrusted@example.com',
            'password': 'client-test-password',
            'workspace': 'developer',
        })
        self.assertEqual(forbidden_developer_login.status_code, 401)
        self.assertEqual(self.client.post('/api/analyze', headers=untrusted_headers, json={
            'request_text': 'A sufficiently long request to test protected access.',
        }).status_code, 403)

        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        self.assertEqual(developer_login.status_code, 200)
        developer_headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}
        self.assertEqual(self.client.get('/api/submissions', headers=developer_headers).status_code, 200)
        self.assertEqual(self.client.post('/api/submissions', headers=developer_headers, json={
            'prompt': 'A project idea with enough detail to submit.',
        }).status_code, 403)

        self.assertEqual(self.client.post('/api/auth/register', json={
            'email': 'developer@example.com',
            'name': 'Client Tester',
            'password': 'developer-test-password',
        }).status_code, 409)

    def test_protected_endpoints_reject_missing_authentication(self):
        self.assertEqual(self.client.get('/api/submissions').status_code, 401)
        self.assertEqual(self.client.post('/api/submissions', json={
            'prompt': 'A project idea with enough detail to submit.',
        }).status_code, 401)
        self.assertEqual(self.client.post('/api/analyze', json={
            'request_text': 'A sufficiently long request to test protected access.',
        }).status_code, 401)
        self.assertEqual(self.client.post('/api/chat', json={
            'message': 'Test chat access.',
        }).status_code, 401)

    def test_analysis_errors_hide_unrecognized_provider_details(self):
        developer_login = self.client.post('/api/auth/login', json={
            'email': 'developer@example.com',
            'password': 'developer-test-password',
            'workspace': 'developer',
        })
        headers = {'Authorization': f"Bearer {developer_login.json()['token']}"}

        with patch('main.analyze_request', side_effect=RuntimeError(
            "401 UNAUTHENTICATED. API key not valid. provider detail"
        )):
            response = self.client.post('/api/analyze', headers=headers, json={
                'request_text': 'A sufficiently long request to test protected access.',
            })

        self.assertEqual(response.status_code, 502)
        self.assertEqual(
            response.json()['detail'],
            'Analysis failed. Check your Gemini API key, model availability and backend logs.',
        )
        self.assertNotIn('provider detail', response.text)

    def test_repeated_failed_login_attempts_are_throttled(self):
        email = f'{uuid.uuid4().hex}@example.com'
        self.client.post('/api/auth/register', json={
            'email': email,
            'name': 'Client Tester',
            'password': 'client-test-password',
        })
        for _ in range(10):
            response = self.client.post('/api/auth/login', json={
                'email': email,
                'password': 'incorrect-password',
                'workspace': 'client',
            })
            self.assertEqual(response.status_code, 401)
        throttled = self.client.post('/api/auth/login', json={
            'email': email,
            'password': 'client-test-password',
            'workspace': 'client',
        })
        self.assertEqual(throttled.status_code, 429)
        self.assertIn('Retry-After', throttled.headers)

    def test_client_registration_requires_a_display_name(self):
        response = self.client.post('/api/auth/register', json={
            'email': f'{uuid.uuid4().hex}@example.com',
            'password': 'client-test-password',
        })
        self.assertEqual(response.status_code, 422)


if __name__ == '__main__':
    unittest.main()
