var home_button = document.getElementById("bottom_bar").children[0];
var profile_button = document.getElementById("bottom_bar").children[1];
var addFile_button = document.getElementById("bottom_bar").children[2];
var settings_button = document.getElementById("bottom_bar").children[3];
var logout_button = document.getElementById("bottom_bar").children[4];

var home_section = document.getElementById("home_container");
var profile_section = document.getElementById("profile_container");
var addFile_section = document.getElementById("addFile_container");
var settings_section = document.getElementById("settings_container");

home_section.style.display = "block";
profile_section.style.display = "none";
addFile_section.style.display = "none";
settings_section.style.display = "none";


home_button.addEventListener("click", function() {
    home_section.style.display = "block";
    profile_section.style.display = "none";
    addFile_section.style.display = "none";
    settings_section.style.display = "none";
});

profile_button.addEventListener("click", function() {
    profile_section.style.display = "block";
    home_section.style.display = "none";
    addFile_section.style.display = "none";
    settings_section.style.display = "none";
});

addFile_button.addEventListener("click", function() {
    addFile_section.style.display = "block";
    home_section.style.display = "none";
    profile_section.style.display = "none";
    settings_section.style.display = "none";
});

settings_button.addEventListener("click", function() {
    settings_section.style.display = "block";
    home_section.style.display = "none";
    profile_section.style.display = "none";
    addFile_section.style.display = "none";
});

logout_button.addEventListener("click", function() {
    window.location.href = "login_register.html";
});

function previewSelectedImage(inputId, imageId) {
    var input = document.getElementById(inputId);
    var image = document.getElementById(imageId);

    input.addEventListener("change", function() {
        var file = input.files && input.files[0];
        if (!file || !file.type.startsWith("image/")) return;

        var reader = new FileReader();
        reader.addEventListener("load", function() {
            image.src = reader.result;
        });
        reader.readAsDataURL(file);
    });
}

previewSelectedImage("cover_image_input", "cover_image");
previewSelectedImage("profile_image_input", "profile_image");

var addQuizFolderForm = document.getElementById("add_quiz_folder_form");
var newQuizFolderName = document.getElementById("new_quiz_folder_name");
var quizFoldersList = document.getElementById("quiz_folders_ulists");
var gameFolderSelect = document.getElementById("game_folder");

function addGameFolderOption(folderName) {
    var exists = Array.from(gameFolderSelect.options).some(function(option) {
        return option.value === folderName;
    });
    if (exists) return;

    var option = document.createElement("option");
    option.value = folderName;
    option.textContent = folderName;
    gameFolderSelect.insertBefore(option, gameFolderSelect.querySelector('option[value="create_new"]'));
}

gameFolderSelect.addEventListener("change", function() {
    if (gameFolderSelect.value !== "create_new") return;

    var folderName = window.prompt("Enter a name for the new folder:");
    if (!folderName || !folderName.trim()) {
        gameFolderSelect.value = "";
        return;
    }

    folderName = folderName.trim();
    var existingFolder = Array.from(quizFoldersList.querySelectorAll(".quiz_folder_name")).some(function(folder) {
        return folder.textContent.toLowerCase() === folderName.toLowerCase();
    });

    if (existingFolder) {
        window.alert("A folder with that name already exists.");
        gameFolderSelect.value = "";
        return;
    }

    addGameFolderOption(folderName);
    gameFolderSelect.value = folderName;
    newQuizFolderName.value = folderName;
    addQuizFolderForm.requestSubmit();
});

addQuizFolderForm.addEventListener("submit", function(event) {
    event.preventDefault();

    var folderName = newQuizFolderName.value.trim();
    if (!folderName) return;

    var folder = document.createElement("li");
    var icon = document.createElement("div");
    icon.className = "quiz_folder_icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "📁";

    var name = document.createElement("div");
    name.className = "quiz_folder_name";
    name.textContent = folderName;

    folder.append(icon, name);
    quizFoldersList.appendChild(folder);
    addGameFolderOption(folderName);
    addQuizFolderForm.reset();
    newQuizFolderName.focus();
});
