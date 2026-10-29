var login_button = document.getElementById('login_register_buttons').children[0];
var register_button = document.getElementById('login_register_buttons').children[1];

var register_form = document.getElementById('register_form');
var login_form = document.getElementById('login_form');

var enter_button_login = document.getElementById('login_button');
var enter_button_register = document.getElementById('register_button');

login_form.style.display = 'flex';
register_form.style.display = 'none';
login_button.classList.add('active');

login_button.addEventListener('click', function() {
    login_form.style.display = 'flex';
    register_form.style.display = 'none';
    login_button.classList.add('active');
    register_button.classList.remove('active');
    
});

register_button.addEventListener('click', function() {
    login_form.style.display = 'none';
    register_form.style.display = 'flex';
    register_button.classList.add('active');
    login_button.classList.remove('active');
    
});

enter_button_login.addEventListener('click', function() {
    var username = document.getElementById('login_username').value;
    var password = document.getElementById('login_password').value;

    if (!username || !password) {
        document.getElementById('login_error_alert').textContent = 'Please fill in all fields.';
    } else {
        document.getElementById('login_error_alert').textContent = '';
        window.location.href = 'home.html';
    }
});

enter_button_register.addEventListener('click', function() {
    var username = document.getElementById('register_username').value;
    var password = document.getElementById('register_password').value;
    var password_confirm = document.getElementById('register_password_confirm').value;

    if (!username || !password || !password_confirm) {
        document.getElementById('register_error_alert').textContent = 'Please fill in all fields.';
    } else if (password !== password_confirm) {
        document.getElementById('register_error_alert').textContent = 'Passwords do not match.';
    } else {
        document.getElementById('register_error_alert').textContent = '';
        window.location.href = 'home.html';
    }
});
