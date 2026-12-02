var login_button = document.getElementById('login_register_buttons').children[0];
var register_button = document.getElementById('login_register_buttons').children[1];

var register_form = document.getElementById('register_form');
var login_form = document.getElementById('login_form');

var enter_button_login = document.getElementById('login_button');
var enter_button_register = document.getElementById('register_button');

var registrationRegex = {
    username: /^(?=[a-zA-Z0-9._-]{3,20}$)(?!.*[._-]{2})[a-zA-Z0-9][a-zA-Z0-9._-]*[a-zA-Z0-9]$/,
    password: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])\S{8,26}$/
};

function getRegistrationFormatError(username, password) {
    if (!registrationRegex.username.test(username)) {
        return 'Username must be 3-20 characters and use only letters, numbers, dots, underscores, or hyphens.';
    }
    if (!registrationRegex.password.test(password)) {
        return 'Password must be 8-26 characters with an uppercase letter, lowercase letter, number, and special character.';
    }
    return '';
}

function activateLogin(){
    login_form.style.display = 'flex';
    register_form.style.display = 'none';
    login_button.classList.add('active');
    register_button.classList.remove('active');
}

function activateRegister(){
    login_form.style.display = 'none';
    register_form.style.display = 'flex';
    register_button.classList.add('active');
    login_button.classList.remove('active');
}

activateLogin();
login_button.addEventListener('click', activateLogin);
register_button.addEventListener('click', activateRegister);

document.querySelectorAll('.password_toggle').forEach(function(toggleButton) {
    toggleButton.addEventListener('click', function() {
        var passwordInput = document.getElementById(toggleButton.dataset.target);
        var isVisible = passwordInput.type === 'text';

        passwordInput.type = isVisible ? 'password' : 'text';
        toggleButton.textContent = isVisible ? 'Show' : 'Hide';
        toggleButton.setAttribute('aria-label', isVisible ? 'Show password' : 'Hide password');
        toggleButton.setAttribute('aria-pressed', String(!isVisible));
    });
});

enter_button_login.addEventListener('click', async function() {
    var username = document.getElementById('login_username').value;
    var password = document.getElementById('login_password').value;

    if (!username || !password) {
        document.getElementById('login_error_alert').textContent = 'Please fill in all fields.';
    } else {
        var errorAlert = document.getElementById('login_error_alert');
        errorAlert.textContent = '';
        try {
            var response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: username, password: password })
            });
            await readApiResponse(response);
            window.location.href = 'home.html';
        } catch (error) {
            errorAlert.textContent = error.message || 'Unable to connect to the server.';
        }
    }
});

enter_button_register.addEventListener('click', async function() {
    var firstName = document.getElementById('register_firstName').value.trim();
    var lastName = document.getElementById('register_lastName').value.trim();
    var username = document.getElementById('register_username').value;
    var password = document.getElementById('register_password').value;
    var password_confirm = document.getElementById('register_password_confirm').value;

    if (!username || !password || !password_confirm) {
        document.getElementById('register_error_alert').textContent = 'Please fill in all fields.';
    } else if (password !== password_confirm) {
        document.getElementById('register_error_alert').textContent = 'Passwords do not match.';
    } else {
        var errorAlert = document.getElementById('register_error_alert');
        var formatError = getRegistrationFormatError(username, password);
        if (formatError) {
            errorAlert.textContent = formatError;
            return;
        }
        errorAlert.textContent = '';
        try {
            var response = await fetch('/api/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ firstName: firstName, lastName: lastName, username: username, password: password })
            });
            await readApiResponse(response);
            window.location.href = 'home.html';
        } catch (error) {
            errorAlert.textContent = error.message || 'Unable to connect to the server.';
        }
    }
});

async function readApiResponse(response) {
    var responseText = await response.text();
    var result;

    try {
        result = responseText ? JSON.parse(responseText) : null;
    } catch (_error) {
        result = null;
    }

    if (!result) {
        if (response.status === 404 || response.status === 405) {
            throw new Error('The API server was not found. Start the app with "npm start" and open http://localhost:3000.');
        }
        throw new Error('The server returned an empty or invalid response (HTTP ' + response.status + '). Check that the app is running with "npm start".');
    }
    if (!response.ok) throw new Error(result.error || 'Request failed (HTTP ' + response.status + ').');
    return result;
}
