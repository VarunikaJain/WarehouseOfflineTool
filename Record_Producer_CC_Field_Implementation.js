// ============================================================================
// ServiceNow Record Producer - CC Email Field Implementation
// ============================================================================
//
// PURPOSE:
//   Add a CC field to a Record Producer form that:
//     1. Accepts multiple email addresses separated by ';'
//     2. Validates each email address contains '@' and '.'
//     3. Sends a copy of the approval email to all CC addresses
//
// IMPLEMENTATION STEPS:
//   Step 1 - Create the CC Variable on the Record Producer
//   Step 2 - Add a Catalog Client Script for email validation
//   Step 3 - Add server-side logic to send CC emails on approval
//
// ============================================================================


// ============================================================================
// STEP 1: CREATE THE CC VARIABLE ON THE RECORD PRODUCER
// ============================================================================
//
// Navigate to: Service Catalog > Catalog Definitions > Record Producers
// Open your Record Producer record.
// Go to the "Variables" related list tab and click "New".
//
// Configure the variable as follows:
//
//   Type            : String (Single Line Text)
//   Question        : CC
//   Name            : cc_email          (this is the internal variable name)
//   Tooltip/Help    : Enter one or more email addresses separated by ';'.
//                     A copy of the approval email will be sent to these addresses.
//   Mandatory       : false             (or true, depending on your requirement)
//   Order           : (set appropriately to position it on the form)
//
// Save the variable.
//
// ============================================================================


// ============================================================================
// STEP 2: CATALOG CLIENT SCRIPT - Email Validation (onChange)
// ============================================================================
//
// Navigate to: Service Catalog > Catalog Definitions > Record Producers
// Open your Record Producer record.
// Go to the "Catalog Client Scripts" related list and click "New".
//
// Configure the Catalog Client Script as:
//
//   Name        : Validate CC Email Addresses
//   UI Type     : Both (or "Mobile / Service Portal" + "Desktop" as needed)
//   Type        : onChange
//   Variable    : cc_email
//   Applies to  : (link it to your Record Producer)
//
// Paste the following script into the "Script" field:
// ----------------------------------------------------------------------------

function onChange(control, oldValue, newValue, isLoading) {
    // Do not validate on initial form load
    if (isLoading || newValue === '') {
        return;
    }

    // Split the input by ';' to get individual email addresses
    var emails = newValue.split(';');
    var invalidEmails = [];

    for (var i = 0; i < emails.length; i++) {
        var email = emails[i].trim();

        // Skip empty entries (e.g. trailing semicolons)
        if (email === '') {
            continue;
        }

        // Validate: must contain '@' and '.'
        if (email.indexOf('@') === -1 || email.indexOf('.') === -1) {
            invalidEmails.push(email);
        }

        // Additional validation: '@' must come before the last '.'
        // and there must be characters before '@', between '@' and '.', and after '.'
        var atIndex = email.indexOf('@');
        var lastDotIndex = email.lastIndexOf('.');
        if (atIndex < 1 || lastDotIndex <= atIndex + 1 || lastDotIndex === email.length - 1) {
            if (invalidEmails.indexOf(email) === -1) {
                invalidEmails.push(email);
            }
        }
    }

    if (invalidEmails.length > 0) {
        // Show an error message on the field
        g_form.showFieldMsg(
            'cc_email',
            'The following email address(es) are invalid: ' + invalidEmails.join(', ') +
            '. Each address must contain "@" and "." (e.g. user@example.com).',
            'error'
        );

        // Optionally, clear the field or revert to old value
        // g_form.setValue('cc_email', oldValue);
    } else {
        // Clear any previous error messages
        g_form.hideFieldMsg('cc_email', true);
    }
}


// ============================================================================
// STEP 2b: CATALOG CLIENT SCRIPT - Email Validation (onSubmit)
// ============================================================================
//
// Create another Catalog Client Script:
//
//   Name        : Validate CC Email on Submit
//   UI Type     : Both
//   Type        : onSubmit
//   Applies to  : (link it to your Record Producer)
//
// Paste the following script into the "Script" field:
// ----------------------------------------------------------------------------

function onSubmit() {
    var ccField = g_form.getValue('cc_email');

    // If the CC field is empty, allow submission (it's optional)
    if (!ccField || ccField.trim() === '') {
        return true;
    }

    var emails = ccField.split(';');
    var invalidEmails = [];

    for (var i = 0; i < emails.length; i++) {
        var email = emails[i].trim();

        if (email === '') {
            continue;
        }

        // Validate: must contain '@' and '.'
        if (email.indexOf('@') === -1 || email.indexOf('.') === -1) {
            invalidEmails.push(email);
            continue;
        }

        // Structural validation
        var atIndex = email.indexOf('@');
        var lastDotIndex = email.lastIndexOf('.');
        if (atIndex < 1 || lastDotIndex <= atIndex + 1 || lastDotIndex === email.length - 1) {
            invalidEmails.push(email);
        }
    }

    if (invalidEmails.length > 0) {
        g_form.addErrorMessage(
            'CC field contains invalid email address(es): ' + invalidEmails.join(', ') +
            '. Each address must contain "@" and "." (e.g. user@example.com). ' +
            'Separate multiple addresses with ";".'
        );
        return false; // Prevent form submission
    }

    return true; // Allow submission
}


// ============================================================================
// STEP 3: SERVER-SIDE - Send CC Emails on Approval
// ============================================================================
//
// OPTION A: Business Rule on the target table (e.g. sc_req_item or your custom table)
//
// Navigate to: System Definition > Business Rules > New
//
//   Name        : Send CC Email on Approval
//   Table       : sc_req_item (or the table your Record Producer creates records on)
//   When        : after
//   Insert      : false
//   Update      : true
//   Condition   : current.approval.changesTo('approved')
//                 (adjust based on your approval field/state)
//
// Paste the following in the "Script" field:
// ----------------------------------------------------------------------------

(function executeRule(current, previous) {

    // Retrieve the CC email addresses from the catalog variables
    var ccEmails = current.variables.cc_email;

    if (!ccEmails || ccEmails.toString().trim() === '') {
        return; // No CC addresses to send to
    }

    // Clean and validate emails server-side as well
    var emailList = ccEmails.toString().split(';');
    var validEmails = [];

    for (var i = 0; i < emailList.length; i++) {
        var email = emailList[i].trim();
        if (email !== '' && email.indexOf('@') !== -1 && email.indexOf('.') !== -1) {
            validEmails.push(email);
        }
    }

    if (validEmails.length === 0) {
        return;
    }

    // Join valid emails with ',' for the email API (ServiceNow uses comma-separated)
    var ccRecipients = validEmails.join(',');

    // OPTION A1: Using GlideEmailOutbound to send a custom email
    var email = new GlideEmailOutbound();
    email.setSubject('Request Approved: ' + current.number);
    email.setBody(
        'Hello,\n\n' +
        'The following request has been approved:\n\n' +
        'Request Number: ' + current.number + '\n' +
        'Short Description: ' + current.short_description + '\n' +
        'Requested by: ' + current.request.requested_for.getDisplayValue() + '\n\n' +
        'This is an informational copy.\n\n' +
        'Regards,\nServiceNow'
    );

    // Add each CC recipient
    for (var j = 0; j < validEmails.length; j++) {
        email.addAddress('cc', validEmails[j]);
    }

    // Add the approver as the primary recipient (TO)
    if (current.assigned_to && current.assigned_to.email) {
        email.addAddress('to', current.assigned_to.email.toString());
    }

    email.save();

    gs.info('CC emails sent to: ' + ccRecipients + ' for request ' + current.number);

})(current, previous);


// ============================================================================
// OPTION B: Using an Event + Notification (Recommended for production)
// ============================================================================
//
// This approach is cleaner and leverages ServiceNow's notification framework.
//
// --- B1: Create a Script Action or Business Rule to fire an event ---
//
// Business Rule (same table/conditions as above):
// ----------------------------------------------------------------------------

(function executeRule_EventBased(current, previous) {

    var ccEmails = current.variables.cc_email;

    if (ccEmails && ccEmails.toString().trim() !== '') {
        // Fire a custom event, passing the CC emails as param1
        gs.eventQueue(
            'custom.request.approved.cc',   // Event name (register this first)
            current,                         // GlideRecord
            ccEmails.toString(),             // param1: CC email addresses
            current.request.requested_for.getDisplayValue()  // param2: requested for
        );
    }

})(current, previous);

//
// --- B2: Register the Event ---
//
// Navigate to: System Policy > Events > Registry > New
//
//   Suffix        : custom.request.approved.cc
//   Table         : sc_req_item (or your target table)
//   Description   : Fires when a request is approved and CC emails need to be sent
//   Application   : (your application scope)
//
//
// --- B3: Create a Notification ---
//
// Navigate to: System Notification > Email > Notifications > New
//
//   Name          : CC Notification - Request Approved
//   Table         : sc_req_item
//   Send when     : Event is fired
//   Event name    : custom.request.approved.cc
//
//   Who will receive:
//     - Check "Event parm 1 contains recipient"
//     - This will use the CC email addresses passed in param1
//
//   OR manually set recipients in an "Advanced" mail script:
//
//   Email Template / Mail Script body example:
//   --------------------------------------------------------------------------
//     Subject: Request ${number} has been approved
//
//     Hello,
//
//     The following request has been approved:
//
//     Request Number: ${number}
//     Short Description: ${short_description}
//     Requested by: ${request.requested_for.name}
//
//     This is an informational copy sent to the CC recipients.
//
//     Regards,
//     ServiceNow
//   --------------------------------------------------------------------------


// ============================================================================
// STEP 4 (OPTIONAL): FLOW DESIGNER APPROACH
// ============================================================================
//
// If using Flow Designer for approvals, you can add a step after the approval
// action to send an email:
//
//   1. Open your Flow in Flow Designer
//   2. After the "Ask for Approval" action, add a new action:
//      Action: "Send Email"
//   3. Configure the email action:
//      - To:       (Approver email from the approval step)
//      - CC:       Use a script step to get: fd_data.trigger.current.variables.cc_email
//      - Subject:  "Request Approved: " + fd_data.trigger.current.number
//      - Body:     (compose your message)
//
// Flow Designer Script Step to parse and validate CC emails:
// ----------------------------------------------------------------------------

(function execute(inputs, outputs) {

    var ccRaw = inputs.cc_email_value; // Pass this from the trigger record
    var validEmails = [];

    if (ccRaw && ccRaw.toString().trim() !== '') {
        var parts = ccRaw.toString().split(';');
        for (var i = 0; i < parts.length; i++) {
            var email = parts[i].trim();
            if (email !== '' && email.indexOf('@') !== -1 && email.indexOf('.') !== -1) {
                var atIdx = email.indexOf('@');
                var dotIdx = email.lastIndexOf('.');
                if (atIdx > 0 && dotIdx > atIdx + 1 && dotIdx < email.length - 1) {
                    validEmails.push(email);
                }
            }
        }
    }

    // Output: comma-separated valid email list for the Send Email action
    outputs.validated_cc_emails = validEmails.join(',');

})(inputs, outputs);


// ============================================================================
// SUMMARY
// ============================================================================
//
// Component                          | Where to Configure
// ---------------------------------- | ------------------------------------------
// CC Variable (String field)         | Record Producer > Variables
// onChange Client Script              | Record Producer > Catalog Client Scripts
// onSubmit Client Script              | Record Producer > Catalog Client Scripts
// Business Rule (send email on       | System Definition > Business Rules
//   approval)                        |   (on the target table)
// Event + Notification (recommended) | System Policy > Events + System Notification
// Flow Designer (if using flows)     | Flow Designer > Your approval flow
//
// VALIDATION RULES:
//   - Each email must contain '@' and '.'
//   - '@' must appear before the last '.'
//   - There must be characters before '@', between '@' and '.', and after '.'
//   - Multiple emails are separated by ';'
//   - Validation runs client-side (onChange + onSubmit) AND server-side
//
// ============================================================================
