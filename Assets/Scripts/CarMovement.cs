using UnityEngine;

public class CarMovement : MonoBehaviour
{
    public float speed = 10f;
    public float rotationSpeed = 100f;
    public bool isPlayerCar = false;
    public bool isMoving = false; // Changed from private to public

    private Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        if (isMoving)
        {
            if (isPlayerCar)
            {
                float moveInput = Input.GetAxis("Vertical");
                float turnInput = Input.GetAxis("Horizontal");

                rb.linearVelocity = transform.up * moveInput * speed;
                rb.angularVelocity = -turnInput * rotationSpeed;
            }
            else
            {
                rb.linearVelocity = transform.up * speed;
            }
        }
    }

    public void StartMoving()
    {
        isMoving = true;
    }

    private void OnTriggerEnter2D(Collider2D other)
    {
        if (other.gameObject.name == "StartFinishLine")
        {
            RaceManager raceManager = FindFirstObjectByType<RaceManager>(); // Updated method
            if (raceManager != null)
            {
                int carIndex = System.Array.IndexOf(raceManager.cars, gameObject);
                if (carIndex != -1)
                {
                    raceManager.OnLapCompleted(carIndex);
                }
            }
        }
    }
}
