from rest_framework import serializers

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        return value.lower()


class RegistrationSerializer(EmailSerializer):
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    password = serializers.CharField(
        min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH,
        trim_whitespace=False, write_only=True,
    )
    confirm_password = serializers.CharField(
        max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True,
    )

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("confirm_password"):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        return attrs


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=254)
    password = serializers.CharField(max_length=MAX_PASSWORD_LENGTH, trim_whitespace=False, write_only=True)


class VerificationSerializer(EmailSerializer):
    code = serializers.RegexField(r"\A[0-9]{6}\Z", required=False, trim_whitespace=False)
    link = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", required=False, trim_whitespace=False)

    def to_internal_value(self, data):
        # CharField otherwise coerces JSON numbers to strings.
        if hasattr(data, "get") and "code" in data and not isinstance(data.get("code"), str):
            raise serializers.ValidationError({"code": "Enter a six-digit code as text."})
        return super().to_internal_value(data)

    def validate(self, attrs):
        if ("code" in attrs) == ("link" in attrs):
            raise serializers.ValidationError("Enter a code or use the verification link.")
        return attrs

class WorkspaceProfileSerializer(serializers.Serializer):
    display_name = serializers.SerializerMethodField()

    def get_display_name(self, user):
        return user.get_full_name() or user.get_username()
