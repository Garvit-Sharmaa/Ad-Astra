// @ts-nocheck
import '../support/commands';

describe('Ad Astra Full User Flow', () => {
  beforeEach(() => {
    cy.intercept('POST', '**/api/auth/guest', {
      statusCode: 200,
      body: {
        token: 'mock-guest-token',
        user: { name: 'Guest Patient', phone: 'GUEST_1234', role: 'PATIENT', isGuest: true },
      },
    }).as('guestLogin');

    cy.intercept('POST', '**/api/ai/describe-skin-image', {
      statusCode: 200,
      body: { description: 'Erythematous scaly plaque observed on forearm.' },
    }).as('describeSkin');

    cy.intercept('POST', '**/api/ai/get-skin-conclusion', {
      statusCode: 200,
      fixture: 'analysisResult.json',
    }).as('skinConclusion');

    cy.intercept('GET', '**/api/hospitals', {
      statusCode: 200,
      fixture: 'hospitals.json',
    }).as('getHospitals');

    cy.intercept('POST', '**/api/bookings', (req) => {
      req.reply({
        statusCode: 201,
        body: {
          ...req.body,
          token: `A-${Math.floor(100 + Math.random() * 900)}-TEST`,
          status: 'PENDING',
        },
      });
    }).as('createBooking');
  });

  it('completes the full patient journey from language selection to OPD booking confirmation', () => {
    // 1. Language Selection
    cy.visit('/');
    cy.contains('English').click();

    // 2. Login as Guest
    cy.contains('Continue as Guest').click();
    cy.wait('@guestLogin');
    cy.contains('How can we help you today?').should('be.visible');

    // 3. Navigate to Skin Analysis and upload photograph
    cy.contains('Skin Problem Analysis').click();
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/skin_image.png', { force: true });
    cy.get('img[alt="Preview"]').should('be.visible');

    // 4. Clinical History MCQ & Triage
    cy.contains('Continue to Analysis').click();
    cy.contains('Less than a week').click();
    cy.contains('Itchy').click();
    cy.contains('Yes, spreading').click();
    cy.contains('Run Clinical Triage').click();

    cy.wait('@describeSkin');
    cy.wait('@skinConclusion');

    // 5. Triage Result -> Booking
    cy.contains('Doctor Consultation Recommended').should('be.visible');
    cy.contains('Book OPD Appointment').click();

    // 6. Patient Details
    cy.get('#yourName').clear().type('Guest User');
    cy.get('#phone').clear().type('9876543210');
    cy.contains('button', 'Next').click();

    // 7. Hospital Selection
    cy.wait('@getHospitals');
    cy.contains('District General Hospital').click();
    cy.contains('button', 'Next').click();

    // 8. Date & Time Slot (select first enabled date button in calendar)
    cy.get('.grid.grid-cols-7.gap-y-1\\.5 button:not(:disabled)').first().click();
    cy.contains('10:00 AM - 11:00 AM').click();
    cy.contains('button', 'Next').click();

    // 9. Confirm Booking
    cy.contains('Appointment Summary').should('be.visible');
    cy.contains('Confirm Booking').click();
    cy.wait('@createBooking');

    // 10. Verify Confirmation Slip
    cy.contains('Booking Confirmed!').should('be.visible');
    cy.contains('Your Booking Token').should('be.visible');
    cy.contains('Done').click();
    cy.contains('How can we help you today?').should('be.visible');
  });
});
